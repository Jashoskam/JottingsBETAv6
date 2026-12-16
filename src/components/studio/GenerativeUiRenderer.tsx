import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { Check, ExternalLink, FileCode2, ShieldAlert, SlidersHorizontal, X } from 'lucide-react';
import type { GenerativeUiBlockSpec } from '../../types/studio';
import { validateGenerativeUiSpec } from '../../lib/agent/generativeUiSchema';
import { Artifact3dViewer } from './Artifact3dViewer';

interface GenerativeUiRendererProps {
  spec: GenerativeUiBlockSpec;
  darkMode?: boolean;
  onAction?: (action: string, payload: Record<string, unknown>) => void;
}

export const GenerativeUiRenderer: React.FC<GenerativeUiRendererProps> = ({
  spec,
  darkMode = false,
  onAction,
}) => {
  const validated = useMemo(() => validateGenerativeUiSpec(spec), [spec]);
  const [formState, setFormState] = useState<Record<string, string>>({});
  const [sliderValue, setSliderValue] = useState<number>(() => Number((spec.payload as any)?.value ?? 50));
  const [compareSplit, setCompareSplit] = useState<number>(50);

  if (validated.ok === false && 'error' in validated) {
    return (
      <div className="rounded-lg border border-red-400/50 bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-300">
        Blocked invalid Generative UI block: {validated.error}
      </div>
    );
  }
  if (!('spec' in validated)) return null;

  const s = validated.spec;
  const p = s.payload as Record<string, any>;

  const shellCls = darkMode
    ? 'border-white/10 bg-[#171B19] text-neutral-100'
    : 'border-black/10 bg-white text-[#141715]';
  const subShellCls = darkMode
    ? 'border-white/10 bg-[#111413]'
    : 'border-black/10 bg-neutral-50';
  const mutedCls = darkMode ? 'text-neutral-400' : 'text-neutral-500';
  const inputCls = darkMode
    ? 'border-white/15 bg-black/35 text-neutral-100'
    : 'border-black/15 bg-neutral-50 text-[#141715]';

  return (
    <div className={`rounded-lg border p-3 ${shellCls}`}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <div>
          <div className="text-xs font-semibold tracking-tight">{s.title}</div>
          {s.subtitle && <div className={`text-[11px] ${mutedCls}`}>{s.subtitle}</div>}
        </div>
        <span className="text-[10px] font-mono uppercase tracking-wider text-neutral-400">
          {s.kind.replace('_', ' ')}
        </span>
      </div>

      {s.kind === 'form' && Array.isArray(p.fields) && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onAction?.('form_submit', { id: s.id, values: formState });
          }}
          className="space-y-2"
        >
          {p.fields.map((f: any) => (
            <label key={f.key} className="block">
              <span className={`mb-1 block text-[11px] font-medium ${darkMode ? 'text-neutral-300' : 'text-neutral-600'}`}>
                {f.label}
              </span>
              {f.type === 'select' && Array.isArray(f.options) ? (
                <select
                  value={formState[f.key] ?? f.defaultValue ?? f.options[0] ?? ''}
                  onChange={(e) => setFormState((prev) => ({ ...prev, [f.key]: e.target.value }))}
                  className={`w-full rounded border px-2 py-1 text-xs ${inputCls}`}
                >
                  {f.options.map((opt: string) => (
                    <option key={opt} value={opt} className={darkMode ? 'bg-[#171B19] text-neutral-100' : ''}>
                      {opt}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type={f.type === 'number' ? 'number' : f.type === 'color' ? 'color' : 'text'}
                  value={formState[f.key] ?? f.defaultValue ?? ''}
                  onChange={(e) => setFormState((prev) => ({ ...prev, [f.key]: e.target.value }))}
                  className={`w-full rounded border px-2 py-1 text-xs ${inputCls}`}
                />
              )}
            </label>
          ))}
          <button
            type="submit"
            className="mt-1 rounded bg-[#141715] px-3 py-1.5 text-xs font-medium text-white hover:bg-neutral-800 dark:bg-[#2E6F4E] dark:hover:bg-[#255C40]"
          >
            {String(p.submitLabel || 'Apply Parameters')}
          </button>
        </form>
      )}

      {s.kind === 'table' && Array.isArray(p.columns) && Array.isArray(p.rows) && (
        <div className={`overflow-x-auto rounded border ${darkMode ? 'border-white/10' : 'border-black/10'}`}>
          <table className="w-full border-collapse text-left text-xs">
            <thead className={darkMode ? 'bg-white/[0.04] text-[11px] font-medium text-neutral-300' : 'bg-neutral-100 text-[11px] font-medium text-neutral-600'}>
              <tr>
                {p.columns.map((col: string, idx: number) => (
                  <th key={idx} className={`border-b px-2.5 py-1.5 ${darkMode ? 'border-white/10' : 'border-black/10'}`}>
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className={darkMode ? 'divide-y divide-white/[0.06]' : 'divide-y divide-black/5'}>
              {p.rows.map((row: any[], rIdx: number) => (
                <tr key={rIdx} className={darkMode ? 'hover:bg-white/[0.03]' : 'hover:bg-neutral-50'}>
                  {row.map((cell, cIdx) => (
                    <td key={cIdx} className="px-2.5 py-1.5 font-mono text-[11px] tabular-nums">
                      {String(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {s.kind === 'chart' && Array.isArray(p.data) && (
        <div className="h-44 w-full">
          <ResponsiveContainer width="100%" height="100%">
            {p.chartType === 'line' ? (
              <LineChart data={p.data}>
                <CartesianGrid strokeDasharray="3 3" stroke={darkMode ? 'rgba(255,255,255,0.08)' : '#e5e5e5'} />
                <XAxis dataKey={String(p.xKey || 'label')} tick={{ fontSize: 10, fill: darkMode ? '#a3a3a3' : '#525252' }} />
                <YAxis tick={{ fontSize: 10, fill: darkMode ? '#a3a3a3' : '#525252' }} />
                <Tooltip contentStyle={darkMode ? { backgroundColor: '#171B19', borderColor: 'rgba(255,255,255,0.12)', color: '#f5f5f5', fontSize: 11 } : undefined} />
                <Line type="monotone" dataKey={String(p.yKey || 'value')} stroke="#2E6F4E" strokeWidth={2} />
              </LineChart>
            ) : p.chartType === 'area' ? (
              <AreaChart data={p.data}>
                <CartesianGrid strokeDasharray="3 3" stroke={darkMode ? 'rgba(255,255,255,0.08)' : '#e5e5e5'} />
                <XAxis dataKey={String(p.xKey || 'label')} tick={{ fontSize: 10, fill: darkMode ? '#a3a3a3' : '#525252' }} />
                <YAxis tick={{ fontSize: 10, fill: darkMode ? '#a3a3a3' : '#525252' }} />
                <Tooltip contentStyle={darkMode ? { backgroundColor: '#171B19', borderColor: 'rgba(255,255,255,0.12)', color: '#f5f5f5', fontSize: 11 } : undefined} />
                <Area type="monotone" dataKey={String(p.yKey || 'value')} stroke="#2E6F4E" fill="#2E6F4E" fillOpacity={0.22} />
              </AreaChart>
            ) : (
              <BarChart data={p.data}>
                <CartesianGrid strokeDasharray="3 3" stroke={darkMode ? 'rgba(255,255,255,0.08)' : '#e5e5e5'} />
                <XAxis dataKey={String(p.xKey || 'label')} tick={{ fontSize: 10, fill: darkMode ? '#a3a3a3' : '#525252' }} />
                <YAxis tick={{ fontSize: 10, fill: darkMode ? '#a3a3a3' : '#525252' }} />
                <Tooltip contentStyle={darkMode ? { backgroundColor: '#171B19', borderColor: 'rgba(255,255,255,0.12)', color: '#f5f5f5', fontSize: 11 } : undefined} />
                <Bar dataKey={String(p.yKey || 'value')} fill="#2E6F4E" radius={[4, 4, 0, 0]} />
              </BarChart>
            )}
          </ResponsiveContainer>
        </div>
      )}

      {s.kind === 'slider' && (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className={`inline-flex items-center gap-1.5 ${darkMode ? 'text-neutral-300' : 'text-neutral-600'}`}>
              <SlidersHorizontal className="w-3.5 h-3.5" />
              {String(p.label || 'Intensity')}
            </span>
            <span className="font-mono tabular-nums font-medium">
              {sliderValue} {String(p.unit || '')}
            </span>
          </div>
          <input
            type="range"
            min={Number(p.min ?? 0)}
            max={Number(p.max ?? 100)}
            step={Number(p.step ?? 1)}
            value={sliderValue}
            onChange={(e) => {
              const v = Number(e.target.value);
              setSliderValue(v);
              onAction?.('slider_change', { id: s.id, value: v });
            }}
            className="w-full accent-[#2E6F4E]"
          />
        </div>
      )}

      {s.kind === 'palette' && Array.isArray(p.swatches) && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {p.swatches.map((sw: any, i: number) => (
            <button
              key={i}
              type="button"
              onClick={() => onAction?.('select_swatch', { id: s.id, swatch: sw })}
              className={`group rounded border p-1.5 text-left ${
                darkMode
                  ? 'border-white/10 hover:border-white/30'
                  : 'border-black/10 hover:border-black/30'
              }`}
            >
              <div className={`h-8 w-full rounded-sm border ${darkMode ? 'border-white/10' : 'border-black/10'}`} style={{ backgroundColor: sw.hex }} />
              <div className="mt-1 truncate text-[11px] font-medium">{sw.name}</div>
              <div className={`font-mono text-[10px] ${mutedCls}`}>{sw.hex}</div>
            </button>
          ))}
        </div>
      )}

      {s.kind === 'comparison' && (
        <div className="space-y-2">
          <div className={`relative h-44 w-full overflow-hidden rounded border ${darkMode ? 'border-white/10 bg-[#111413]' : 'border-black/10 bg-neutral-100'}`}>
            <img src={String(p.afterUrl)} alt="After" className="absolute inset-0 h-full w-full object-cover" />
            <div className="absolute inset-0 overflow-hidden" style={{ width: `${compareSplit}%` }}>
              <img src={String(p.beforeUrl)} alt="Before" className="h-full w-full object-cover max-w-none" />
            </div>
            <div className="absolute top-2 left-2 rounded bg-black/65 px-1.5 py-0.5 text-[10px] text-white">
              {String(p.beforeLabel || 'Before')}
            </div>
            <div className="absolute top-2 right-2 rounded bg-black/65 px-1.5 py-0.5 text-[10px] text-white">
              {String(p.afterLabel || 'After')}
            </div>
          </div>
          <input
            type="range"
            min={5}
            max={95}
            value={compareSplit}
            onChange={(e) => setCompareSplit(Number(e.target.value))}
            className="w-full accent-[#2E6F4E]"
          />
        </div>
      )}

      {s.kind === 'file_card' && (
        <div className={`flex items-center justify-between gap-2 rounded border px-2.5 py-2 text-xs ${subShellCls}`}>
          <div className="flex items-center gap-2 min-w-0">
            <FileCode2 className="w-4 h-4 shrink-0 text-[#2E6F4E]" />
            <div className="min-w-0">
              <div className="font-medium truncate">{String(p.fileName)}</div>
              <div className={`text-[11px] ${mutedCls}`}>
                {String(p.sourceApp || 'Workspace')} {p.sizeLabel ? `· ${p.sizeLabel}` : ''}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onAction?.('open_file_card', { id: s.id, ...p })}
            className={`rounded border px-2 py-1 text-[11px] font-medium inline-flex items-center gap-1 ${
              darkMode
                ? 'border-white/15 bg-[#1B1F1D] hover:bg-white/10'
                : 'border-black/15 bg-white hover:bg-neutral-100'
            }`}
          >
            <ExternalLink className="w-3 h-3" /> Open
          </button>
        </div>
      )}

      {s.kind === 'timeline' && Array.isArray(p.tracks) && (
        <div className="space-y-1.5">
          {p.tracks.map((tr: any, idx: number) => (
            <div key={idx} className={`rounded border p-2 text-[11px] ${subShellCls}`}>
              <div className="mb-1 flex justify-between font-medium">
                <span>{tr.label}</span>
                <span className={`font-mono tabular-nums ${mutedCls}`}>
                  {tr.startSec}s - {tr.endSec}s
                </span>
              </div>
              <div className={`h-2 w-full rounded overflow-hidden ${darkMode ? 'bg-white/10' : 'bg-neutral-200'}`}>
                <div
                  className="h-full bg-[#2E6F4E]"
                  style={{ width: `${Math.min(100, Math.max(12, ((tr.endSec - tr.startSec) / Math.max(1, tr.endSec + 2)) * 100))}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      {s.kind === 'media_preview' && (
        <div className={`rounded border overflow-hidden ${darkMode ? 'border-white/10 bg-[#111413]' : 'border-black/10 bg-neutral-100'}`}>
          {p.mediaType === 'video' ? (
            <video
              src={String(p.url)}
              controls
              title={String(p.caption || s.title || 'Embedded video')}
              aria-label={String(p.caption || s.title || 'Embedded video')}
              className="w-full max-h-56"
            >
              Your browser does not support embedded video playback.
            </video>
          ) : p.mediaType === 'audio' ? (
            <audio src={String(p.url)} controls className="w-full p-2" />
          ) : (
            <img src={String(p.url)} alt={String(p.caption || s.title)} className="w-full max-h-56 object-contain" />
          )}
        </div>
      )}

      {s.kind === 'viewer_3d' && (
        <Artifact3dViewer title={String(p.format || s.title)} modelUrl={String(p.modelUrl)} height={220} />
      )}

      {s.kind === 'approval' && (
        <div className="rounded border border-amber-500/35 bg-amber-500/10 p-2.5 text-xs space-y-2">
          <div className="flex items-start gap-2">
            <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div>
              <div className="font-medium text-amber-950 dark:text-amber-100">{String(p.actionSummary)}</div>
              <div className="text-[11px] text-amber-800 dark:text-amber-300">
                Permission: {String(p.permissionRequired)} {p.estimatedCost ? `· Est. cost: ${p.estimatedCost}` : ''}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onAction?.('approval_decision', { id: s.id, approved: true })}
              className="rounded bg-[#2E6F4E] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#24593E] inline-flex items-center gap-1"
            >
              <Check className="w-3 h-3" /> Approve
            </button>
            <button
              type="button"
              onClick={() => onAction?.('approval_decision', { id: s.id, approved: false })}
              className={`rounded border px-2.5 py-1 text-[11px] font-medium inline-flex items-center gap-1 ${
                darkMode
                  ? 'border-white/15 bg-[#1B1F1D] hover:bg-white/10'
                  : 'border-black/15 bg-white hover:bg-neutral-100'
              }`}
            >
              <X className="w-3 h-3" /> Deny
            </button>
          </div>
        </div>
      )}

      {s.kind === 'workflow_diagram' && Array.isArray(p.nodes) && (
        <div className="flex flex-wrap items-center gap-2">
          {p.nodes.map((n: any, idx: number) => (
            <div key={n.id} className="flex items-center gap-2">
              <div className={`rounded border px-2.5 py-1.5 text-[11px] ${subShellCls}`}>
                <div className="font-medium">{n.label}</div>
                <div className={`text-[10px] font-mono ${mutedCls}`}>{n.status}</div>
              </div>
              {idx < p.nodes.length - 1 && <span className="text-neutral-400 text-xs">-&gt;</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
