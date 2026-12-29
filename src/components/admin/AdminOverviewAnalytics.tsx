import React, { useMemo, useState } from 'react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  Database,
  FileText,
  Flame,
  HardDrive,
  KeyRound,
  Scale,
  ShieldCheck,
  UserCog,
  Users,
} from 'lucide-react';
import { useAppTheme } from '../../context/ThemeContext';
import type {
  ActivityHeatmapPayload,
  AdminEgressAnalyticsPayload,
  AdminModuleId,
  AdminOverviewPayload,
  CalendarHeatmapCell,
} from '../../types/admin';
import { formatBytesCompact } from '../../utils/adminRouting';

function formatUptime(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h >= 24) {
    const d = Math.floor(h / 24);
    return `${d}d ${h % 24}h`;
  }
  return h > 0 ? `${h}h ${m}m` : `${m}m ${seconds % 60}s`;
}

function formatRelativeTime(iso: string | null): string {
  if (!iso) return 'Never';
  const diffSec = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

const PLAN_PIE_COLORS: Record<string, string> = {
  free: '#64748B',
  pro: '#6366F1',
  team: '#0EA5E9',
  developer: '#10B981',
};

function getHeatCellClass(value: number, max: number): string {
  if (value <= 0 || max <= 0) {
    return 'bg-slate-100 dark:bg-white/[0.04] border-slate-200/70 dark:border-white/[0.06]';
  }
  const ratio = value / max;
  if (ratio < 0.25) {
    return 'bg-indigo-100 dark:bg-indigo-950/70 border-indigo-200/80 dark:border-indigo-500/25';
  }
  if (ratio < 0.5) {
    return 'bg-indigo-300 dark:bg-indigo-700/70 border-indigo-400/70 dark:border-indigo-500/40';
  }
  if (ratio < 0.78) {
    return 'bg-indigo-500 dark:bg-indigo-500/85 border-indigo-600/70 dark:border-indigo-400/60';
  }
  return 'bg-indigo-700 dark:bg-indigo-400 border-indigo-800 dark:border-indigo-300';
}

function getCalendarCellClass(level: 0 | 1 | 2 | 3 | 4): string {
  if (level === 0) {
    return 'bg-slate-100 dark:bg-white/[0.04] border-slate-200/70 dark:border-white/[0.06]';
  }
  if (level === 1) {
    return 'bg-emerald-100 dark:bg-emerald-950/75 border-emerald-200 dark:border-emerald-500/25';
  }
  if (level === 2) {
    return 'bg-emerald-300 dark:bg-emerald-700/75 border-emerald-400/80 dark:border-emerald-500/40';
  }
  if (level === 3) {
    return 'bg-emerald-500 dark:bg-emerald-500/85 border-emerald-600 dark:border-emerald-400/60';
  }
  return 'bg-emerald-700 dark:bg-emerald-400 border-emerald-800 dark:border-emerald-300';
}

const ActivityHeatmapCard: React.FC<{ heatmap: ActivityHeatmapPayload }> = ({ heatmap }) => {
  const [hoveredCell, setHoveredCell] = useState<{
    day: string;
    hour: number;
    count: number;
  } | null>(null);

  const hours = useMemo(() => Array.from({ length: 24 }, (_, i) => i), []);

  return (
    <div className="border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div>
          <div className="flex items-center gap-2">
            <Flame className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-neutral-200">
              7×24 Platform Activity Heatmap (UTC)
            </h2>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-neutral-400 mt-0.5">
            Live request, audit, and user telemetry density grouped by day-of-week and UTC hour
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-[11px] font-mono tabular-nums">
          <div>
            <span className="text-slate-400 dark:text-neutral-500">Events: </span>
            <span className="font-semibold text-slate-900 dark:text-white">
              {heatmap.totalEvents.toLocaleString()}
            </span>
          </div>
          <div>
            <span className="text-slate-400 dark:text-neutral-500">Peak: </span>
            <span className="font-semibold text-indigo-600 dark:text-indigo-400">
              {heatmap.peakDayLabel} · {heatmap.peakHourLabel}
            </span>
          </div>
        </div>
      </div>

      {/* Hour Header Row */}
      <div className="overflow-x-auto pb-1">
        <div className="min-w-[640px]">
          <div className="grid grid-cols-[44px_repeat(24,minmax(0,1fr))] gap-1 mb-1.5">
            <div />
            {hours.map((h) => (
              <div
                key={h}
                className="text-center text-[9px] font-mono tabular-nums text-slate-400 dark:text-neutral-500"
              >
                {h % 3 === 0 ? String(h).padStart(2, '0') : ''}
              </div>
            ))}
          </div>

          <div className="space-y-1">
            {heatmap.days.map((dayLabel, dIdx) => (
              <div
                key={dayLabel}
                className="grid grid-cols-[44px_repeat(24,minmax(0,1fr))] gap-1 items-center"
              >
                <div className="text-[10px] font-mono font-medium text-slate-500 dark:text-neutral-400 pr-1.5 text-right">
                  {dayLabel}
                </div>
                {hours.map((hIdx) => {
                  const val = heatmap.matrix?.[dIdx]?.[hIdx] || 0;
                  const isHovered =
                    hoveredCell?.day === dayLabel && hoveredCell?.hour === hIdx;
                  return (
                    <button
                      key={`${dIdx}-${hIdx}`}
                      type="button"
                      onMouseEnter={() => setHoveredCell({ day: dayLabel, hour: hIdx, count: val })}
                      onFocus={() => setHoveredCell({ day: dayLabel, hour: hIdx, count: val })}
                      onMouseLeave={() => setHoveredCell(null)}
                      title={`${dayLabel} ${String(hIdx).padStart(2, '0')}:00 UTC — ${val} events`}
                      aria-label={`${dayLabel} ${hIdx}:00 UTC: ${val} events`}
                      className={`h-5 rounded-[4px] border transition-transform cursor-pointer ${getHeatCellClass(
                        val,
                        heatmap.maxCell
                      )} ${
                        isHovered
                          ? 'ring-2 ring-indigo-500 dark:ring-indigo-300 scale-110 z-10'
                          : ''
                      }`}
                    />
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Bottom Inspector & Intensity Scale */}
      <div className="mt-3 pt-3 border-t border-slate-200/80 dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
        <div className="text-slate-600 dark:text-neutral-300 tabular-nums">
          {hoveredCell ? (
            <span>
              <strong className="text-slate-900 dark:text-white">{hoveredCell.day}</strong>{' '}
              {String(hoveredCell.hour).padStart(2, '0')}:00–
              {String((hoveredCell.hour + 1) % 24).padStart(2, '0')}:00 UTC:{' '}
              <strong className="text-indigo-600 dark:text-indigo-400">
                {hoveredCell.count.toLocaleString()} events
              </strong>
            </span>
          ) : (
            <span className="text-slate-400 dark:text-neutral-500">
              Hover any cell to inspect exact UTC hour activity volume
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 text-[10px] text-slate-400 dark:text-neutral-500">
          <span>Idle</span>
          {[0, 0.2, 0.45, 0.7, 1].map((r, i) => (
            <span
              key={i}
              className={`w-3 h-3 rounded-[3px] border inline-block ${getHeatCellClass(
                r === 0 ? 0 : Math.max(1, r * 100),
                100
              )}`}
            />
          ))}
          <span>Peak</span>
        </div>
      </div>
    </div>
  );
};

const CalendarTrafficHeatmapCard: React.FC<{ cells: CalendarHeatmapCell[] }> = ({ cells }) => {
  const [selected, setSelected] = useState<CalendarHeatmapCell | null>(null);
  const activeDays = useMemo(() => cells.filter((c) => c.requests > 0).length, [cells]);
  const total35dRequests = useMemo(
    () => cells.reduce((sum, c) => sum + c.requests, 0),
    [cells]
  );

  return (
    <div className="border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl p-5 flex flex-col justify-between shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
      <div>
        <div className="flex items-center justify-between gap-2 mb-1">
          <div className="flex items-center gap-2">
            <CalendarDays className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-neutral-200">
              35-Day Traffic Intensity
            </h2>
          </div>
          <span className="text-[11px] font-mono tabular-nums text-emerald-600 dark:text-emerald-400 font-semibold">
            {activeDays}/35 active days
          </span>
        </div>
        <p className="text-[11px] text-slate-500 dark:text-neutral-400 mb-4">
          Daily request cadence across the last 5 weeks ({total35dRequests.toLocaleString()} total
          reqs)
        </p>

        <div className="grid grid-cols-7 gap-1.5">
          {cells.map((cell) => {
            const isActive = selected?.date === cell.date;
            return (
              <button
                key={cell.date}
                type="button"
                onMouseEnter={() => setSelected(cell)}
                onFocus={() => setSelected(cell)}
                onClick={() => setSelected(cell)}
                title={`${cell.label} (${cell.date}): ${cell.requests} reqs · ${formatBytesCompact(
                  cell.egressBytes
                )}`}
                className={`h-7 rounded-md border transition-transform cursor-pointer flex items-center justify-center text-[9px] font-mono tabular-nums ${getCalendarCellClass(
                  cell.level
                )} ${
                  isActive ? 'ring-2 ring-emerald-500 dark:ring-emerald-300 scale-105' : ''
                } ${
                  cell.level >= 3
                    ? 'text-white dark:text-slate-950 font-semibold'
                    : 'text-slate-500 dark:text-neutral-400'
                }`}
              >
                {cell.date.slice(8)}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-4 pt-3 border-t border-slate-200/80 dark:border-white/[0.06] text-[11px] font-mono">
        {selected ? (
          <div className="flex flex-wrap items-center justify-between gap-2 tabular-nums">
            <span className="font-semibold text-slate-900 dark:text-white">{selected.label}</span>
            <span className="text-slate-600 dark:text-neutral-300">
              {selected.requests.toLocaleString()} reqs · {formatBytesCompact(selected.egressBytes)}{' '}
              · {selected.activeUsers} users
            </span>
          </div>
        ) : (
          <div className="flex items-center justify-between text-[10px] text-slate-400 dark:text-neutral-500">
            <span>Select a day square to inspect metrics</span>
            <span className="inline-flex items-center gap-1">
              <span>Low</span>
              {([0, 1, 2, 3, 4] as const).map((lvl) => (
                <span
                  key={lvl}
                  className={`w-2.5 h-2.5 rounded-[2px] border inline-block ${getCalendarCellClass(
                    lvl
                  )}`}
                />
              ))}
              <span>High</span>
            </span>
          </div>
        )}
      </div>
    </div>
  );
};

interface AdminOverviewViewProps {
  data: AdminOverviewPayload | null;
  loading: boolean;
  onNavigate: (module: AdminModuleId) => void;
}

export const AdminOverviewView: React.FC<AdminOverviewViewProps> = ({
  data,
  loading,
  onNavigate,
}) => {
  const { isLight } = useAppTheme();

  const chartColors = {
    grid: isLight ? '#e2e8f0' : 'rgba(255,255,255,0.08)',
    axis: isLight ? '#94a3b8' : '#64748b',
    tick: isLight ? '#475569' : '#94a3b8',
    tooltipBg: isLight ? '#ffffff' : '#0d1018',
    tooltipBorder: isLight ? '#e2e8f0' : 'rgba(255,255,255,0.12)',
    tooltipText: isLight ? '#0f172a' : '#f1f5f9',
  };

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-28 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] animate-pulse"
            />
          ))}
        </div>
        <div className="h-72 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] animate-pulse" />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl p-8 text-center text-sm text-slate-500 dark:text-neutral-400">
        No telemetry snapshot loaded yet. Click Refresh to query live metrics.
      </div>
    );
  }

  const {
    kpis,
    dailySeries,
    activityHeatmap,
    calendarHeatmap,
    planDistribution,
    subsystemRadar,
    governanceSummary,
    runtime,
    recentAuditLogs,
  } = data;

  const dbPct = Math.min(100, (kpis.totalStorageBytes / kpis.supabaseDbLimitBytes) * 100);
  const egressPct = Math.min(100, (kpis.egressBytes30d / kpis.supabaseEgressLimitBytes) * 100);

  const pieSlices = (planDistribution || []).filter((p) => p.count > 0);
  const effectivePieData =
    pieSlices.length > 0
      ? pieSlices
      : [{ tier: 'free' as const, label: 'Free', count: 1, storageBytes: 0 }];

  return (
    <div className="space-y-6">
      {data.launch && <section className="rounded-xl border p-4">
        <h3 className="font-semibold">Beta activity since server start</h3>
        <p className="text-xs opacity-70">Opt-in event counts. Repeat actions count separately.</p>
        <dl className="mt-4 grid grid-cols-2 md:grid-cols-3 gap-3">
          {Object.entries(data.launch).map(([key,value]) => <div key={key}>
            <dt className="text-xs capitalize">{key.replaceAll('_',' ')}</dt>
            <dd className="text-xl font-semibold">{value}</dd>
          </div>)}
        </dl>
      </section>}
      {/* Operational Alerts Strip (only when actionable) */}
      {(runtime.maintenanceEnabled || !runtime.supabaseAdminConnected || egressPct >= 75) && (
        <div className="border border-amber-300 dark:border-amber-500/35 bg-amber-50 dark:bg-amber-950/20 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5 text-amber-900 dark:text-amber-200">
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>
              {runtime.maintenanceEnabled
                ? 'Maintenance Mode is currently ACTIVE for non-admin users.'
                : !runtime.supabaseAdminConnected
                ? 'SUPABASE_SECRET_KEY is not configured on the server; user inspection is running in hybrid local fallback mode.'
                : `30-day measured egress reached ${egressPct.toFixed(1)}% of the 5 GB Supabase Free tier ceiling.`}
            </span>
          </div>
          <button
            type="button"
            onClick={() =>
              onNavigate(
                runtime.maintenanceEnabled ? 'controls' : egressPct >= 75 ? 'analytics' : 'routing'
              )
            }
            className="text-amber-800 dark:text-amber-300 hover:text-amber-950 dark:hover:text-amber-100 font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Inspect</span>
            <kbd className="px-1 py-0.5 rounded bg-amber-100 dark:bg-amber-500/20 border border-amber-300 dark:border-amber-500/40 font-mono text-[10px]">
              {runtime.maintenanceEnabled ? 'F' : egressPct >= 75 ? 'A' : 'R'}
            </kbd>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Primary KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <div className="border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-neutral-400 mb-2">
            <span className="font-medium">Total Accounts</span>
            <Users className="w-3.5 h-3.5 text-slate-400 dark:text-neutral-500" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {kpis.totalUsers.toLocaleString()}
          </div>
          <div className="mt-2 flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500 dark:text-neutral-400">
            <span className="text-emerald-600 dark:text-emerald-400 font-medium">
              {kpis.activeUsers24h} active 24h
            </span>
            <span>{kpis.activeUsers7d} / 7d</span>
          </div>
        </div>

        <div className="border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-neutral-400 mb-2">
            <span className="font-medium">Workspaces &amp; Docs</span>
            <FileText className="w-3.5 h-3.5 text-slate-400 dark:text-neutral-500" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {kpis.totalDocuments.toLocaleString()}
          </div>
          <div className="mt-2 flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500 dark:text-neutral-400">
            <span>{kpis.totalWorkspaces.toLocaleString()} workspaces</span>
            <span>{kpis.paidOrElevatedUsers} elevated</span>
          </div>
        </div>

        <div className="border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-neutral-400 mb-2">
            <span className="font-medium">30d Measured Egress</span>
            <Activity className="w-3.5 h-3.5 text-slate-400 dark:text-neutral-500" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {formatBytesCompact(kpis.egressBytes30d)}
          </div>
          <div className="mt-2 space-y-1.5">
            <div className="h-1.5 w-full bg-slate-100 dark:bg-white/[0.08] rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full ${
                  egressPct >= 80
                    ? 'bg-red-500'
                    : egressPct >= 50
                    ? 'bg-amber-500'
                    : 'bg-emerald-500'
                }`}
                style={{ width: `${Math.max(2, egressPct)}%` }}
              />
            </div>
            <div className="flex justify-between text-[11px] font-mono tabular-nums text-slate-500 dark:text-neutral-400">
              <span>{egressPct.toFixed(2)}% of 5 GB cap</span>
              <span>{kpis.totalRequests30d.toLocaleString()} reqs</span>
            </div>
          </div>
        </div>

        <div className="border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-neutral-400 mb-2">
            <span className="font-medium">Document DB Footprint</span>
            <Database className="w-3.5 h-3.5 text-slate-400 dark:text-neutral-500" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {formatBytesCompact(kpis.totalStorageBytes)}
          </div>
          <div className="mt-2 space-y-1.5">
            <div className="h-1.5 w-full bg-slate-100 dark:bg-white/[0.08] rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full ${
                  dbPct >= 80 ? 'bg-red-500' : dbPct >= 50 ? 'bg-amber-500' : 'bg-indigo-500'
                }`}
                style={{ width: `${Math.max(2, dbPct)}%` }}
              />
            </div>
            <div className="flex justify-between text-[11px] font-mono tabular-nums text-slate-500 dark:text-neutral-400">
              <span>{dbPct.toFixed(2)}% of 500 MB DB</span>
              <span>{kpis.activeCanvasKeys} API keys</span>
            </div>
          </div>
        </div>
      </div>

      {/* Governance, RBAC & Legal Posture Strip */}
      {governanceSummary && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <div className="border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50 dark:bg-indigo-500/10 flex items-center justify-center shrink-0">
                <UserCog className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              </div>
              <div>
                <div className="text-xs font-bold text-slate-900 dark:text-white">
                  Power Distribution &amp; Operator Roles
                </div>
                <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-neutral-400 mt-0.5">
                  {governanceSummary.totalOperators} operator(s) ·{' '}
                  {governanceSummary.superAdminCount} Super Admin(s) · Separation of Duties{' '}
                  <span
                    className={
                      governanceSummary.superAdminCount <= 3
                        ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                        : 'text-amber-600 dark:text-amber-400 font-semibold'
                    }
                  >
                    {governanceSummary.superAdminCount <= 3 ? 'BALANCED' : 'REVIEW'}
                  </span>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('roles')}
              className="h-8 px-3 rounded-lg border border-slate-200 dark:border-white/[0.1] hover:border-indigo-400 dark:hover:border-indigo-500/50 bg-slate-50 dark:bg-[#090b10] text-xs font-medium text-slate-700 dark:text-neutral-200 inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
            >
              <span>Manage Roles</span>
              <kbd className="px-1 py-0.5 rounded bg-white dark:bg-white/[0.06] border border-slate-200 dark:border-white/[0.1] font-mono text-[10px]">
                P
              </kbd>
              <ArrowRight className="w-3 h-3 text-indigo-600 dark:text-indigo-400" />
            </button>
          </div>

          <div className="border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10 flex items-center justify-center shrink-0">
                <Scale className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              </div>
              <div>
                <div className="text-xs font-bold text-slate-900 dark:text-white">
                  Legal &amp; Privacy Protocols (GDPR · CCPA · DPDP)
                </div>
                <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-neutral-400 mt-0.5">
                  {governanceSummary.compliancePassedCount}/{governanceSummary.complianceTotalCount}{' '}
                  controls verified · {governanceSummary.pendingDsarCount} active DSAR · IP Masking{' '}
                  <span
                    className={
                      governanceSummary.ipAnonymizationEnabled
                        ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                        : 'text-amber-600 dark:text-amber-400 font-semibold'
                    }
                  >
                    {governanceSummary.ipAnonymizationEnabled ? 'ON' : 'OFF'}
                  </span>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('compliance')}
              className="h-8 px-3 rounded-lg border border-slate-200 dark:border-white/[0.1] hover:border-emerald-400 dark:hover:border-emerald-500/50 bg-slate-50 dark:bg-[#090b10] text-xs font-medium text-slate-700 dark:text-neutral-200 inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
            >
              <span>Compliance</span>
              <kbd className="px-1 py-0.5 rounded bg-white dark:bg-white/[0.06] border border-slate-200 dark:border-white/[0.1] font-mono text-[10px]">
                C
              </kbd>
              <ArrowRight className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
            </button>
          </div>
        </div>
      )}

      {/* Heatmap Row: 7x24 Matrix + 35-Day Calendar */}
      {(activityHeatmap || (calendarHeatmap && calendarHeatmap.length > 0)) && (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
          {activityHeatmap && (
            <div className="xl:col-span-2">
              <ActivityHeatmapCard heatmap={activityHeatmap} />
            </div>
          )}
          {calendarHeatmap && calendarHeatmap.length > 0 && (
            <CalendarTrafficHeatmapCard cells={calendarHeatmap} />
          )}
        </div>
      )}

      {/* Multi-Series Composed Chart + Control Plane Posture */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-neutral-200">
                14-Day Multi-Metric Pulse (Requests, Egress &amp; Active Users)
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-neutral-400 mt-0.5">
                Correlated view of outbound egress (MB), request bars, and daily active user curve
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('analytics')}
              className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:text-indigo-500 dark:hover:text-indigo-300 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>Full Egress Report</span>
              <kbd className="px-1 py-0.5 rounded bg-slate-100 dark:bg-white/[0.06] border border-slate-200 dark:border-white/[0.1] font-mono text-[10px] text-slate-600 dark:text-neutral-300">
                A
              </kbd>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={dailySeries} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="egressFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#6366F1" stopOpacity={isLight ? 0.25 : 0.35} />
                    <stop offset="95%" stopColor="#6366F1" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke={chartColors.grid} strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="label"
                  stroke={chartColors.axis}
                  tick={{ fill: chartColors.tick, fontSize: 11, fontFamily: 'JetBrains Mono' }}
                  tickLine={false}
                />
                <YAxis
                  yAxisId="left"
                  stroke={chartColors.axis}
                  tick={{ fill: chartColors.tick, fontSize: 11, fontFamily: 'JetBrains Mono' }}
                  tickLine={false}
                  width={48}
                />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  stroke={chartColors.axis}
                  tick={{ fill: chartColors.tick, fontSize: 11, fontFamily: 'JetBrains Mono' }}
                  tickLine={false}
                  width={52}
                  unit=" MB"
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: chartColors.tooltipBg,
                    borderColor: chartColors.tooltipBorder,
                    color: chartColors.tooltipText,
                    borderRadius: 10,
                    fontSize: 12,
                    fontFamily: 'JetBrains Mono',
                  }}
                />
                <Legend
                  wrapperStyle={{
                    fontSize: 11,
                    fontFamily: 'JetBrains Mono',
                    paddingTop: 6,
                  }}
                />
                <Bar
                  yAxisId="left"
                  dataKey="requests"
                  name="Requests"
                  fill={isLight ? '#cbd5e1' : 'rgba(148,163,184,0.28)'}
                  radius={[4, 4, 0, 0]}
                  barSize={14}
                />
                <Area
                  yAxisId="right"
                  type="monotone"
                  dataKey="egressMb"
                  name="Egress (MB)"
                  stroke="#6366F1"
                  strokeWidth={2}
                  fill="url(#egressFill)"
                />
                <Line
                  yAxisId="left"
                  type="monotone"
                  dataKey="activeUsers"
                  name="Active Users"
                  stroke="#10B981"
                  strokeWidth={2}
                  dot={{ r: 3, fill: '#10B981' }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl p-5 flex flex-col justify-between shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
          <div>
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-neutral-200 mb-3">
              Control Plane Posture
            </h2>
            <div className="divide-y divide-slate-200/80 dark:divide-white/[0.06] text-xs">
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-slate-500 dark:text-neutral-400">Maintenance Mode</span>
                <span
                  className={`font-mono text-[11px] font-semibold ${
                    runtime.maintenanceEnabled
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {runtime.maintenanceEnabled ? 'ENABLED' : 'NOMINAL'}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-slate-500 dark:text-neutral-400">Broadcast Banner</span>
                <span className="font-mono text-[11px] font-medium text-slate-700 dark:text-neutral-300">
                  {runtime.bannerEnabled ? 'LIVE' : 'OFF'}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-slate-500 dark:text-neutral-400">Feature Flags Disabled</span>
                <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-neutral-200">
                  {runtime.disabledFlagsCount} / 5
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-slate-500 dark:text-neutral-400">Supabase Service Role</span>
                <span
                  className={`font-mono text-[11px] font-semibold ${
                    runtime.supabaseAdminConnected
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {runtime.supabaseAdminConnected ? 'CONNECTED' : 'FALLBACK'}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-slate-500 dark:text-neutral-400">Suspended Accounts</span>
                <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-neutral-200">
                  {kpis.suspendedUsers}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-slate-500 dark:text-neutral-400">Server Uptime / Heap</span>
                <span className="font-mono tabular-nums text-slate-700 dark:text-neutral-300">
                  {formatUptime(runtime.uptimeSec)} · {runtime.heapUsedMb} MB
                </span>
              </div>
            </div>
          </div>

          <div className="pt-3.5 mt-3 border-t border-slate-200 dark:border-white/[0.08] grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onNavigate('users')}
              className="h-9 px-2.5 rounded-xl border border-slate-200 dark:border-white/[0.1] hover:border-indigo-400 dark:hover:border-indigo-500/50 bg-slate-50 dark:bg-[#090b10] text-xs font-medium text-slate-700 dark:text-neutral-200 inline-flex items-center justify-between gap-1 cursor-pointer transition-colors"
            >
              <span className="truncate">Users</span>
              <span className="inline-flex items-center gap-1 shrink-0">
                <kbd className="px-1 py-0.5 rounded bg-white dark:bg-white/[0.06] border border-slate-200 dark:border-white/[0.1] font-mono text-[9px]">
                  U
                </kbd>
                <ArrowRight className="w-3 h-3 text-indigo-600 dark:text-indigo-400" />
              </span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('controls')}
              className="h-9 px-2.5 rounded-xl border border-slate-200 dark:border-white/[0.1] hover:border-indigo-400 dark:hover:border-indigo-500/50 bg-slate-50 dark:bg-[#090b10] text-xs font-medium text-slate-700 dark:text-neutral-200 inline-flex items-center justify-between gap-1 cursor-pointer transition-colors"
            >
              <span className="truncate">Flags</span>
              <span className="inline-flex items-center gap-1 shrink-0">
                <kbd className="px-1 py-0.5 rounded bg-white dark:bg-white/[0.06] border border-slate-200 dark:border-white/[0.1] font-mono text-[9px]">
                  F
                </kbd>
                <ArrowRight className="w-3 h-3 text-indigo-600 dark:text-indigo-400" />
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Diversified Analytics Row: Plan Distribution Donut + Subsystem Radar */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-neutral-200">
                Account Plan &amp; Tier Distribution
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-neutral-400 mt-0.5">
                Active accounts and measured database storage segmented by plan tier
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('users')}
              className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:text-indigo-500 inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Directory</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={effectivePieData}
                    dataKey="count"
                    nameKey="label"
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={80}
                    paddingAngle={3}
                  >
                    {effectivePieData.map((entry) => (
                      <Cell
                        key={entry.tier}
                        fill={PLAN_PIE_COLORS[entry.tier] || '#6366F1'}
                        stroke={isLight ? '#ffffff' : '#0d1018'}
                        strokeWidth={2}
                      />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: chartColors.tooltipBg,
                      borderColor: chartColors.tooltipBorder,
                      color: chartColors.tooltipText,
                      borderRadius: 10,
                      fontSize: 12,
                      fontFamily: 'JetBrains Mono',
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>

            <div className="divide-y divide-slate-200/70 dark:divide-white/[0.06] text-xs">
              {(planDistribution || []).map((item) => (
                <div key={item.tier} className="py-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: PLAN_PIE_COLORS[item.tier] || '#6366F1' }}
                    />
                    <span className="font-medium text-slate-800 dark:text-neutral-200">
                      {item.label}
                    </span>
                  </div>
                  <div className="font-mono tabular-nums text-right">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {item.count}
                    </span>
                    <span className="text-slate-400 dark:text-neutral-500 ml-2 text-[11px]">
                      {formatBytesCompact(item.storageBytes)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-neutral-200">
                Subsystem Bandwidth Radar (30d Share %)
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-neutral-400 mt-0.5">
                Relative load distribution across core JottingLabs backend surfaces
              </p>
            </div>
            <span className="text-[11px] font-mono text-slate-400 dark:text-neutral-500">
              6 surfaces
            </span>
          </div>

          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart
                cx="50%"
                cy="50%"
                outerRadius="72%"
                data={
                  subsystemRadar && subsystemRadar.length > 0
                    ? subsystemRadar
                    : [
                        { subsystem: 'Documents', category: 'documents' as const, sharePct: 0, bytes: 0 },
                        { subsystem: 'Canvas API', category: 'canvasApi' as const, sharePct: 0, bytes: 0 },
                        { subsystem: 'AI Synthesis', category: 'ai' as const, sharePct: 0, bytes: 0 },
                        { subsystem: 'Code Runner', category: 'codeRunner' as const, sharePct: 0, bytes: 0 },
                        { subsystem: 'CMS Assets', category: 'cmsAssets' as const, sharePct: 0, bytes: 0 },
                        { subsystem: 'Auth & Profile', category: 'authProfile' as const, sharePct: 0, bytes: 0 },
                      ]
                }
              >
                <PolarGrid stroke={chartColors.grid} />
                <PolarAngleAxis
                  dataKey="subsystem"
                  tick={{ fill: chartColors.tick, fontSize: 10, fontFamily: 'JetBrains Mono' }}
                />
                <PolarRadiusAxis
                  angle={30}
                  domain={[0, 100]}
                  tick={{ fill: chartColors.axis, fontSize: 9, fontFamily: 'JetBrains Mono' }}
                />
                <Tooltip
                  formatter={(value: any) => [`${value}%`, 'Bandwidth Share']}
                  contentStyle={{
                    backgroundColor: chartColors.tooltipBg,
                    borderColor: chartColors.tooltipBorder,
                    color: chartColors.tooltipText,
                    borderRadius: 10,
                    fontSize: 12,
                    fontFamily: 'JetBrains Mono',
                  }}
                />
                <Radar
                  name="Egress Share %"
                  dataKey="sharePct"
                  stroke="#6366F1"
                  fill="#6366F1"
                  fillOpacity={isLight ? 0.25 : 0.35}
                />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Recent Immutable Audit Activity */}
      <div className="border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
        <div className="px-4 py-3.5 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-neutral-200">
              Recent Operator Audit Events
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('audit')}
            className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:text-indigo-500 dark:hover:text-indigo-300 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>All Audit Logs</span>
            <kbd className="px-1 py-0.5 rounded bg-slate-100 dark:bg-white/[0.06] border border-slate-200 dark:border-white/[0.1] font-mono text-[10px] text-slate-600 dark:text-neutral-300">
              L
            </kbd>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {recentAuditLogs.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500 dark:text-neutral-400">
            No administrative mutations logged yet. Actions you take in this console appear here
            immediately.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-white/[0.08] text-[11px] font-mono uppercase text-slate-500 dark:text-neutral-400 bg-slate-50/90 dark:bg-[#090b10]">
                  <th className="py-2.5 px-4 font-medium">Action</th>
                  <th className="py-2.5 px-4 font-medium">Summary</th>
                  <th className="py-2.5 px-4 font-medium">Operator</th>
                  <th className="py-2.5 px-4 font-medium text-right">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-white/[0.06] text-xs">
                {recentAuditLogs.map((log) => (
                  <tr
                    key={log.id}
                    className="hover:bg-slate-50/90 dark:hover:bg-white/[0.03] transition-colors"
                  >
                    <td className="py-2.5 px-4 font-mono text-[11px] text-indigo-600 dark:text-indigo-300 whitespace-nowrap">
                      {log.action}
                    </td>
                    <td className="py-2.5 px-4 text-slate-800 dark:text-neutral-200">
                      {log.summary}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[11px] text-slate-500 dark:text-neutral-400 whitespace-nowrap">
                      {log.actorEmail}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-[11px] text-slate-500 dark:text-neutral-400 text-right whitespace-nowrap">
                      {formatRelativeTime(log.timestamp)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

interface AdminEgressAnalyticsViewProps {
  data: AdminEgressAnalyticsPayload | null;
  loading: boolean;
  days: 7 | 14 | 30;
  onChangeDays: (days: 7 | 14 | 30) => void;
  onInspectUser: (userId: string) => void;
}

export const AdminEgressAnalyticsView: React.FC<AdminEgressAnalyticsViewProps> = ({
  data,
  loading,
  days,
  onChangeDays,
  onInspectUser,
}) => {
  const { isLight } = useAppTheme();

  const chartColors = {
    grid: isLight ? '#e2e8f0' : 'rgba(255,255,255,0.08)',
    axis: isLight ? '#94a3b8' : '#64748b',
    tick: isLight ? '#475569' : '#94a3b8',
    tooltipBg: isLight ? '#ffffff' : '#0d1018',
    tooltipBorder: isLight ? '#e2e8f0' : 'rgba(255,255,255,0.12)',
    tooltipText: isLight ? '#0f172a' : '#f1f5f9',
  };

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div className="h-32 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] animate-pulse" />
        <div className="h-80 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] animate-pulse" />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl p-8 text-center text-xs text-slate-500 dark:text-neutral-400">
        No egress data available yet.
      </div>
    );
  }

  const { cycleSummary, dailyBreakdown, categoryTotals, topConsumers } = data;

  return (
    <div className="space-y-6">
      {/* Supabase Free-Tier Budget Bars */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-neutral-200">
                30-Day Egress Budget (Supabase Free 5 GB)
              </h2>
            </div>
            <span className="text-xs font-mono font-semibold tabular-nums text-slate-700 dark:text-neutral-300">
              {cycleSummary.egressPctUsed.toFixed(2)}%
            </span>
          </div>
          <div className="h-2 w-full bg-slate-100 dark:bg-white/[0.08] rounded-full overflow-hidden mb-4">
            <div
              className={`h-full rounded-full ${
                cycleSummary.egressPctUsed >= 80
                  ? 'bg-red-500'
                  : cycleSummary.egressPctUsed >= 50
                  ? 'bg-amber-500'
                  : 'bg-emerald-500'
              }`}
              style={{ width: `${Math.max(1.5, cycleSummary.egressPctUsed)}%` }}
            />
          </div>
          <div className="grid grid-cols-3 gap-3 text-xs border-t border-slate-200 dark:border-white/[0.08] pt-3">
            <div>
              <div className="text-slate-500 dark:text-neutral-400 text-[11px]">Used (30d)</div>
              <div className="font-mono tabular-nums text-slate-900 dark:text-white font-semibold mt-0.5">
                {formatBytesCompact(cycleSummary.usedEgressBytes)}
              </div>
            </div>
            <div>
              <div className="text-slate-500 dark:text-neutral-400 text-[11px]">Avg / Day</div>
              <div className="font-mono tabular-nums text-slate-900 dark:text-white font-semibold mt-0.5">
                {formatBytesCompact(cycleSummary.avgDailyEgressBytes)}
              </div>
            </div>
            <div>
              <div className="text-slate-500 dark:text-neutral-400 text-[11px]">Projected 30d</div>
              <div className="font-mono tabular-nums text-slate-900 dark:text-white font-semibold mt-0.5">
                {formatBytesCompact(cycleSummary.projected30dEgressBytes)}
              </div>
            </div>
          </div>
        </div>

        <div className="border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <HardDrive className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-neutral-200">
                Database Storage Footprint (500 MB Ceiling)
              </h2>
            </div>
            <span className="text-xs font-mono font-semibold tabular-nums text-slate-700 dark:text-neutral-300">
              {cycleSummary.dbPctUsed.toFixed(2)}%
            </span>
          </div>
          <div className="h-2 w-full bg-slate-100 dark:bg-white/[0.08] rounded-full overflow-hidden mb-4">
            <div
              className={`h-full rounded-full ${
                cycleSummary.dbPctUsed >= 80
                  ? 'bg-red-500'
                  : cycleSummary.dbPctUsed >= 50
                  ? 'bg-amber-500'
                  : 'bg-indigo-500'
              }`}
              style={{ width: `${Math.max(1.5, cycleSummary.dbPctUsed)}%` }}
            />
          </div>
          <div className="grid grid-cols-3 gap-3 text-xs border-t border-slate-200 dark:border-white/[0.08] pt-3">
            <div>
              <div className="text-slate-500 dark:text-neutral-400 text-[11px]">Measured DB</div>
              <div className="font-mono tabular-nums text-slate-900 dark:text-white font-semibold mt-0.5">
                {formatBytesCompact(cycleSummary.usedDbStorageBytes)}
              </div>
            </div>
            <div>
              <div className="text-slate-500 dark:text-neutral-400 text-[11px]">
                Remaining Headroom
              </div>
              <div className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400 font-semibold mt-0.5">
                {formatBytesCompact(
                  Math.max(0, cycleSummary.freeTierDbLimitBytes - cycleSummary.usedDbStorageBytes)
                )}
              </div>
            </div>
            <div>
              <div className="text-slate-500 dark:text-neutral-400 text-[11px]">
                Requests ({days}d)
              </div>
              <div className="font-mono tabular-nums text-slate-900 dark:text-white font-semibold mt-0.5">
                {cycleSummary.totalRequests.toLocaleString()}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Stacked Daily Egress Breakdown Bar Chart */}
      <div className="border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-neutral-200">
              Egress per Day by Endpoint Category (MB)
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-neutral-400 mt-0.5">
              Measured server outbound payloads across documents, auth, Canvas API, AI, and code
              runner
            </p>
          </div>
          <div className="inline-flex rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-100/80 dark:bg-[#090b10] p-0.5 text-xs font-mono">
            {([7, 14, 30] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => onChangeDays(d)}
                className={`px-2.5 py-1 rounded-lg cursor-pointer transition-colors ${
                  days === d
                    ? 'bg-indigo-600 text-white font-semibold'
                    : 'text-slate-600 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {d}d
              </button>
            ))}
          </div>
        </div>

        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={dailyBreakdown} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid stroke={chartColors.grid} strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="label"
                stroke={chartColors.axis}
                tick={{ fill: chartColors.tick, fontSize: 11, fontFamily: 'JetBrains Mono' }}
                tickLine={false}
              />
              <YAxis
                stroke={chartColors.axis}
                tick={{ fill: chartColors.tick, fontSize: 11, fontFamily: 'JetBrains Mono' }}
                tickLine={false}
                width={52}
                unit=" MB"
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: chartColors.tooltipBg,
                  borderColor: chartColors.tooltipBorder,
                  color: chartColors.tooltipText,
                  borderRadius: 10,
                  fontSize: 12,
                  fontFamily: 'JetBrains Mono',
                }}
              />
              <Bar dataKey="documentsMb" stackId="a" name="Documents" fill="#16A34A" />
              <Bar dataKey="canvasApiMb" stackId="a" name="Canvas API" fill="#6366F1" />
              <Bar dataKey="aiMb" stackId="a" name="AI" fill="#0EA5E9" />
              <Bar dataKey="codeRunnerMb" stackId="a" name="Code Runner" fill="#D97706" />
              <Bar dataKey="cmsAssetsMb" stackId="a" name="CMS & Assets" fill="#A855F7" />
              <Bar dataKey="authProfileMb" stackId="a" name="Auth & Profile" fill="#64748B" />
              <Bar dataKey="otherMb" stackId="a" name="Other" fill="#94A3B8" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Category Table & Top Consumers Table */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        <div className="lg:col-span-2 border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
          <div className="px-4 py-3.5 border-b border-slate-200 dark:border-white/[0.08]">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-neutral-200">
              Egress Share by Subsystem
            </h3>
          </div>
          <div className="divide-y divide-slate-200/70 dark:divide-white/[0.06]">
            {categoryTotals.map((cat) => (
              <div key={cat.category} className="px-4 py-2.5 text-xs">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="font-medium text-slate-800 dark:text-neutral-200">
                    {cat.label}
                  </span>
                  <span className="font-mono tabular-nums text-slate-600 dark:text-neutral-300">
                    {formatBytesCompact(cat.bytes)} ({cat.sharePct}%)
                  </span>
                </div>
                <div className="h-1.5 w-full bg-slate-100 dark:bg-white/[0.08] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-indigo-600 dark:bg-indigo-500 rounded-full"
                    style={{ width: `${Math.min(100, cat.sharePct)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-3 border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
          <div className="px-4 py-3.5 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-neutral-200">
              Top Users by Storage &amp; Bandwidth
            </h3>
            <KeyRound className="w-3.5 h-3.5 text-slate-400 dark:text-neutral-500" />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-white/[0.08] text-[11px] font-mono uppercase text-slate-500 dark:text-neutral-400 bg-slate-50/90 dark:bg-[#090b10]">
                  <th className="py-2.5 px-4 font-medium">User</th>
                  <th className="py-2.5 px-4 font-medium">Tier</th>
                  <th className="py-2.5 px-4 font-medium text-right">DB Storage</th>
                  <th className="py-2.5 px-4 font-medium text-right">Egress</th>
                  <th className="py-2.5 px-4 font-medium text-right">Reqs</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-white/[0.06] text-xs">
                {topConsumers.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="py-6 text-center text-slate-500 dark:text-neutral-400"
                    >
                      No metered user traffic yet.
                    </td>
                  </tr>
                ) : (
                  topConsumers.map((u) => (
                    <tr
                      key={u.userId}
                      onClick={() => onInspectUser(u.userId)}
                      className="hover:bg-slate-50/90 dark:hover:bg-white/[0.03] cursor-pointer transition-colors"
                    >
                      <td className="py-2.5 px-4 font-mono text-[11px] text-slate-800 dark:text-neutral-200">
                        <span className="inline-flex items-center gap-1.5">
                          <span>{u.email}</span>
                          <ArrowRight className="w-3 h-3 text-slate-400 dark:text-neutral-500" />
                        </span>
                      </td>
                      <td className="py-2.5 px-4 uppercase font-mono text-[10px] text-slate-500 dark:text-neutral-400">
                        {u.planTier}
                      </td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-right text-slate-800 dark:text-neutral-200">
                        {formatBytesCompact(u.storageBytes)}
                      </td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-right text-emerald-600 dark:text-emerald-400 font-medium">
                        {formatBytesCompact(u.egressBytes)}
                      </td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-right text-slate-500 dark:text-neutral-400">
                        {u.requests.toLocaleString()}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
