import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUp,
  Camera,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Layers,
  Loader2,
  Paperclip,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Square,
  X,
  XCircle,
} from 'lucide-react';
import type {
  AgentRunRecord,
  AgentTaskNode,
  AnnotationContextPayload,
  BrandKitConfig,
  GenerativeUiBlockSpec,
  StudioArtifact,
  StudioCanvasNode,
  UniversalProviderKind,
  UniversalProviderStatus,
} from '../../types/studio';
import { GenerativeUiRenderer } from './GenerativeUiRenderer';

export type AssistantExecMode = 'agent' | 'chat' | 'ensemble-parallel' | 'ensemble-handoff';

export interface HarnessSlotState {
  slot: 'claude' | 'chatgpt';
  providerLabel: string;
  model: string;
  text: string;
  status: 'pending' | 'streaming' | 'done' | 'error';
  error?: string;
}

export interface AssistantChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  runId?: string;
  promptText?: string;
  harnessMode?: 'parallel' | 'handoff';
  harnessSlots?: HarnessSlotState[];
  handoffNote?: string;
  attachments?: Array<{ name: string; mimeType: string; previewUrl?: string }>;
  artifacts?: StudioArtifact[];
  generativeUi?: GenerativeUiBlockSpec[];
  error?: string;
}

interface StudioAssistantPanelProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  width: number;
  onResizeWidth: (w: number) => void;
  projectTitle: string;
  messages: AssistantChatMessage[];
  activeRun: AgentRunRecord | null;
  runsHistory: AgentRunRecord[];
  providers: UniversalProviderStatus[];
  selectedProviderId: UniversalProviderKind;
  selectedModel: string;
  onSelectProvider: (id: UniversalProviderKind, model: string) => void;
  selectedNodes: StudioCanvasNode[];
  pendingAnnotations: AnnotationContextPayload[];
  onClearAnnotation: (id: string) => void;
  connectedApps: string[];
  onToggleConnectedApp: (appId: string) => void;
  availableAppIds: string[];
  activeBrandKit: BrandKitConfig | null;
  onSubmitPrompt: (
    prompt: string,
    mode: AssistantExecMode,
    attachments: Array<{ name: string; mimeType: string; base64Data: string; previewUrl?: string }>
  ) => void;
  onStageHarnessToCanvas?: (msg: AssistantChatMessage) => Promise<void>;
  onCaptureCanvasScreenshot: () => Promise<{ name: string; mimeType: string; base64Data: string; previewUrl: string } | null>;
  onControlRun: (runId: string, action: 'pause' | 'resume' | 'cancel') => void;
  onApproveTask: (runId: string, taskId: string, approved: boolean) => void;
  onInspectArtifact: (artifact: StudioArtifact) => void;
  onRetryRun: (objective: string) => void;
  onOpenAccountsModal: () => void;
  darkMode: boolean;
}

export const StudioAssistantPanel: React.FC<StudioAssistantPanelProps> = ({
  collapsed,
  onToggleCollapse,
  width,
  onResizeWidth,
  projectTitle,
  messages,
  activeRun,
  runsHistory,
  providers,
  selectedProviderId,
  selectedModel,
  onSelectProvider,
  selectedNodes,
  pendingAnnotations,
  onClearAnnotation,
  connectedApps,
  onToggleConnectedApp,
  availableAppIds,
  activeBrandKit,
  onSubmitPrompt,
  onStageHarnessToCanvas,
  onCaptureCanvasScreenshot,
  onControlRun,
  onApproveTask,
  onInspectArtifact,
  onRetryRun,
  onOpenAccountsModal,
  darkMode,
}) => {
  const [tab, setTab] = useState<'chat' | 'feed'>('chat');
  const [execMode, setExecMode] = useState<AssistantExecMode>('agent');
  const [stagingMsgId, setStagingMsgId] = useState<string | null>(null);
  const [prompt, setPrompt] = useState('');
  const [attachments, setAttachments] = useState<
    Array<{ name: string; mimeType: string; base64Data: string; previewUrl?: string }>
  >([]);
  const [showContextPicker, setShowContextPicker] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleMouseDownResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = width;
    const onMove = (ev: MouseEvent) => {
      onResizeWidth(Math.max(300, Math.min(540, startW + (startX - ev.clientX))));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    for (const file of files.slice(0, 4)) {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result || '');
        const base64 = result.includes(',') ? result.split(',')[1] : result;
        setAttachments((prev) => [
          ...prev,
          {
            name: file.name,
            mimeType: file.type || 'application/octet-stream',
            base64Data: base64,
            previewUrl: file.type.startsWith('image/') ? result : undefined,
          },
        ]);
      };
      reader.readAsDataURL(file);
    }
    e.target.value = '';
  };

  const handleScreenshot = async () => {
    const snap = await onCaptureCanvasScreenshot();
    if (snap) {
      setAttachments((prev) => [...prev, snap]);
    }
  };

  const submit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = prompt.trim();
    if (!trimmed && attachments.length === 0) return;
    onSubmitPrompt(trimmed || 'Inspect attached canvas visual.', execMode, attachments);
    setPrompt('');
    setAttachments([]);
  };

  if (collapsed) {
    return (
      <div
        className={`flex h-full w-11 shrink-0 flex-col items-center border-l py-3 ${
          darkMode ? 'border-white/[0.08] bg-[#111413] text-neutral-300' : 'border-black/10 bg-white text-[#141715]'
        }`}
      >
        <button
          type="button"
          onClick={onToggleCollapse}
          title="Expand AI assistant"
          className={`rounded-md p-2 ${darkMode ? 'hover:bg-white/10' : 'hover:bg-black/5'}`}
        >
          <Sparkles className="w-4 h-4 text-[#2E6F4E]" />
        </button>
      </div>
    );
  }

  const activeProvider = providers.find((p) => p.id === selectedProviderId);
  const bgCls = darkMode ? 'border-white/[0.07] bg-[#0F1211] text-neutral-100' : 'border-black/[0.07] bg-[#FAF9F7] text-[#141715]';
  const cardCls = darkMode ? 'border-white/[0.08] bg-[#161918]' : 'border-black/[0.08] bg-white';
  const mutedCls = darkMode ? 'text-neutral-400' : 'text-neutral-500';

  const renderTaskCard = (task: AgentTaskNode, runId: string) => {
    const isWait = task.status === 'waiting_approval';
    const isRun = task.status === 'running';
    const isDone = task.status === 'completed';
    const isFail = task.status === 'failed';
    return (
      <div key={task.id} className={`rounded-lg border p-2.5 text-xs ${cardCls}`}>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="font-medium truncate">{task.title}</div>
            <div className={`text-[11px] ${mutedCls}`}>{task.actionSummary}</div>
          </div>
          <span className="shrink-0 font-mono text-[10px] flex items-center gap-1">
            {isRun && <Loader2 className="w-3 h-3 animate-spin text-[#2E6F4E]" />}
            {isDone && <CheckCircle2 className="w-3 h-3 text-[#2E6F4E]" />}
            {isFail && <XCircle className="w-3 h-3 text-red-500" />}
            {isWait && <ShieldAlert className="w-3 h-3 text-amber-500" />}
            {!isRun && !isDone && !isFail && !isWait && <Clock className="w-3 h-3 text-neutral-400" />}
            {task.status}
          </span>
        </div>

        <div className="mt-1 flex items-center justify-between text-[10px] font-mono text-neutral-400">
          <span>{task.toolId}</span>
          <span>{task.riskLevel}</span>
        </div>

        {task.error && (
          <div className="mt-2 rounded border border-red-500/25 bg-red-500/10 px-2 py-1 text-[11px] text-red-600 dark:text-red-300">
            {task.error}
          </div>
        )}

        {isWait && (
          <div className="mt-2 rounded border border-amber-500/30 bg-amber-500/10 p-2 space-y-2">
            <div className="text-[11px] text-amber-800 dark:text-amber-200">
              {task.approvalReason || 'Confirmation required before executing this action.'}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onApproveTask(runId, task.id, true)}
                className="rounded bg-[#2E6F4E] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#24593E] inline-flex items-center gap-1"
              >
                <Check className="w-3 h-3" /> Approve & Run
              </button>
              <button
                type="button"
                onClick={() => onApproveTask(runId, task.id, false)}
                className="rounded border border-black/15 dark:border-white/15 bg-white dark:bg-black/30 px-2.5 py-1 text-[11px] font-medium hover:bg-black/5 dark:hover:bg-white/10 inline-flex items-center gap-1"
              >
                <X className="w-3 h-3" /> Deny
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <aside style={{ width }} className={`relative z-20 flex h-full shrink-0 flex-col border-l ${bgCls}`}>
      {/* Resize Handle */}
      <div
        onMouseDown={handleMouseDownResize}
        className="absolute top-0 left-0 h-full w-1 cursor-col-resize hover:bg-[#2E6F4E]/40"
      />

      {/* Header matching FLORA Ivy clean split */}
      <div className={`flex h-11 shrink-0 items-center justify-between border-b px-3.5 ${darkMode ? 'border-white/10' : 'border-black/[0.07]'}`}>
        <div className="flex items-center gap-2 min-w-0">
          <span className="truncate text-[13px] font-semibold">{projectTitle}</span>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2.5 text-xs">
            <button
              type="button"
              onClick={() => setTab('chat')}
              className={tab === 'chat' ? 'font-semibold text-current' : mutedCls}
            >
              Chat
            </button>
            <button
              type="button"
              onClick={() => setTab('feed')}
              className={tab === 'feed' ? 'font-semibold text-current' : mutedCls}
            >
              Feed
            </button>
          </div>
          <button
            type="button"
            onClick={onToggleCollapse}
            title="Collapse assistant"
            className={`rounded p-1 hover:bg-black/5 dark:hover:bg-white/10 ${mutedCls}`}
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Model, Provider & Context Strip */}
      <div className={`border-b px-3 py-2 space-y-1.5 text-[11px] ${darkMode ? 'border-white/10' : 'border-black/[0.06]'}`}>
        <div className="flex items-center justify-between gap-2">
          <select
            value={`${selectedProviderId}::${selectedModel}`}
            onChange={(e) => {
              const [pid, mdl] = e.target.value.split('::');
              onSelectProvider(pid as UniversalProviderKind, mdl || 'default');
            }}
            className={`flex-1 truncate rounded border px-2 py-1 text-[11px] outline-none ${
              darkMode
                ? 'border-white/10 bg-[#171B19] text-neutral-200'
                : 'border-black/10 bg-white text-[#141715]'
            }`}
          >
            {providers.map((p) =>
              (p.models.length > 0 ? p.models : [p.defaultModel]).map((m) => (
                <option
                  key={`${p.id}::${m}`}
                  value={`${p.id}::${m}`}
                  className={darkMode ? 'bg-[#171B19] text-neutral-100' : 'bg-white text-[#141715]'}
                >
                  {p.name} — {m} {p.available ? '' : '(Not connected)'}
                </option>
              ))
            )}
          </select>
          <button
            type="button"
            onClick={() => setShowContextPicker((s) => !s)}
            title="Project & App Context"
            className={`rounded border px-2 py-1 inline-flex items-center gap-1 ${
              darkMode ? 'border-white/10 hover:bg-white/5' : 'border-black/10 bg-white hover:bg-neutral-50'
            }`}
          >
            <SlidersHorizontal className="w-3 h-3" />
            <span>Context</span>
          </button>
        </div>

        {/* Compact Execution Mode Switcher: Single Agent, Stream, or Claude+ChatGPT Harness */}
        <div className="grid grid-cols-4 gap-1 pt-0.5">
          {(
            [
              { id: 'agent', label: 'Agent DAG' },
              { id: 'chat', label: 'Stream' },
              { id: 'ensemble-parallel', label: 'Claude × GPT' },
              { id: 'ensemble-handoff', label: 'Claude → GPT' },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setExecMode(m.id)}
              className={`rounded border px-1.5 py-1 text-center text-[10px] font-medium transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] truncate ${
                execMode === m.id
                  ? 'border-[#141715] bg-[#141715] text-white dark:border-[#2E6F4E] dark:bg-[#2E6F4E] scale-[1.02] hover:scale-[1.04] shadow-sm'
                  : darkMode
                  ? 'border-white/10 text-neutral-400 hover:bg-white/5 hover:scale-[1.02]'
                  : 'border-black/10 bg-white text-neutral-600 hover:bg-neutral-50 hover:scale-[1.02]'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {activeProvider && !activeProvider.available && execMode !== 'ensemble-parallel' && execMode !== 'ensemble-handoff' && (
          <div className="flex items-center justify-between gap-2 rounded border border-amber-500/30 bg-amber-500/10 px-2 py-1 text-[10.5px] text-amber-800 dark:text-amber-200">
            <span className="truncate">{activeProvider.statusReason}</span>
            <button type="button" onClick={onOpenAccountsModal} className="shrink-0 underline font-medium">
              Configure
            </button>
          </div>
        )}

        {showContextPicker && (
          <div className={`rounded border p-2 space-y-2 ${cardCls}`}>
            <div>
              <div className={`mb-1 text-[10.5px] font-medium ${mutedCls}`}>Target Connected Apps</div>
              <div className="flex flex-wrap gap-1">
                {availableAppIds.slice(0, 10).map((appId) => {
                  const active = connectedApps.includes(appId);
                  return (
                    <button
                      key={appId}
                      type="button"
                      onClick={() => onToggleConnectedApp(appId)}
                      className={`rounded border px-1.5 py-0.5 text-[10px] ${
                        active
                          ? 'border-[#2E6F4E] bg-[#2E6F4E]/15 text-[#2E6F4E] dark:text-emerald-300 font-medium'
                          : 'border-black/10 dark:border-white/10 text-neutral-500'
                      }`}
                    >
                      {appId}
                    </button>
                  );
                })}
              </div>
            </div>
            {activeBrandKit && (
              <div className={`text-[10.5px] ${mutedCls}`}>
                Brand Kit active: <span className="font-medium text-current">{activeBrandKit.name}</span>
              </div>
            )}
          </div>
        )}

        {/* Selected Canvas Nodes & Pending Visual Annotations */}
        {(selectedNodes.length > 0 || pendingAnnotations.length > 0) && (
          <div className="flex flex-wrap items-center gap-1 pt-0.5">
            {selectedNodes.map((n) => (
              <span
                key={n.id}
                className="inline-flex items-center gap-1 rounded border border-[#2E6F4E]/30 bg-[#2E6F4E]/10 px-1.5 py-0.5 text-[10px] text-[#2E6F4E] dark:text-emerald-300"
              >
                <Layers className="w-2.5 h-2.5" />
                {n.title}
              </span>
            ))}
            {pendingAnnotations.map((a) => (
              <span
                key={a.annotationId}
                className="inline-flex items-center gap-1 rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] text-amber-800 dark:text-amber-200"
              >
                Region ({Math.round(a.normalizedBounds.x * 100)}%, {Math.round(a.normalizedBounds.y * 100)}%)
                <button type="button" onClick={() => onClearAnnotation(a.annotationId)}>
                  <X className="w-2.5 h-2.5" />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Main Scrollable Chat or Feed Area */}
      <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-4">
        {tab === 'feed' ? (
          <div className="space-y-3">
            {runsHistory.length === 0 ? (
              <div className={`text-xs ${mutedCls}`}>No agent runs executed yet in this project.</div>
            ) : (
              runsHistory.map((run) => (
                <div key={run.id} className={`rounded-xl border p-3 space-y-2 ${cardCls}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-xs font-medium">{run.objective}</div>
                    <span className="font-mono text-[10px] text-neutral-400">{run.status}</span>
                  </div>
                  <div className="space-y-1.5">
                    {run.tasks.map((t) => renderTaskCard(t, run.id))}
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-neutral-400">
                    <span>{run.providerId} · {run.durationMs ? `${(run.durationMs / 1000).toFixed(1)}s` : 'active'}</span>
                    <button
                      type="button"
                      onClick={() => onRetryRun(run.objective)}
                      className="inline-flex items-center gap-1 hover:text-current"
                    >
                      <RotateCcw className="w-3 h-3" /> Rerun
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        ) : (
          <>
            {messages.length === 0 && (
              <div className={`py-6 text-center text-xs space-y-3 ${mutedCls}`}>
                <Sparkles className="w-5 h-5 mx-auto text-[#2E6F4E]" />
                <div className="font-medium text-current">JottingLabs Workspace Agent</div>
                <p className="max-w-[260px] mx-auto leading-relaxed">
                  Select objects on the canvas, annotate regions, or launch a one-click workflow across 3D, brand design, and media.
                </p>
                <div className="grid grid-cols-1 gap-1.5 pt-1 text-left">
                  {[
                    {
                      label: '3D Product Study',
                      hint: 'Interactive 3D viewport + Blender script',
                      prompt:
                        'Create an interactive 3D studio lighting study of a matte forest-green & brushed aluminum desktop speaker in Blender/3D preview.',
                    },
                    {
                      label: 'Brand Identity & SVG',
                      hint: 'Vector mark + Northlight artboard',
                      prompt:
                        'Design a minimalist geometric SVG logo mark and campaign hero artboard aligned with our active Brand Kit.',
                    },
                    {
                      label: 'Social Launch Assets',
                      hint: 'Multi-ratio campaign artboards & copy',
                      prompt:
                        'Generate a 3-piece social launch artboard campaign with headline, subcopy, and visual direction on the canvas.',
                    },
                    {
                      label: 'Video Cutdown EDL',
                      hint: 'FFmpeg cutdown & timeline spec',
                      prompt:
                        'Build a 15-second launch teaser timeline cutdown plan and FFmpeg processing spec from our canvas storyboards.',
                    },
                  ].map((starter) => (
                    <button
                      key={starter.label}
                      type="button"
                      onClick={() => onSubmitPrompt(starter.prompt, 'agent', [])}
                      className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] hover:border-[#2E6F4E] hover:scale-[1.015] active:scale-[0.99] ${cardCls}`}
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-current truncate">{starter.label}</div>
                        <div className={`text-[10.5px] truncate ${mutedCls}`}>{starter.hint}</div>
                      </div>
                      <ArrowUp className="w-3.5 h-3.5 shrink-0 rotate-45 text-[#2E6F4E]" />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((msg) => (
              <div key={msg.id} className="space-y-2">
                {msg.role === 'user' ? (
                  <div className="ml-auto max-w-[88%] rounded-xl border border-black/10 bg-white px-3.5 py-2.5 text-[13px] text-[#141715] shadow-sm dark:border-white/10 dark:bg-[#222724] dark:text-neutral-100">
                    <div className="whitespace-pre-wrap">{msg.text}</div>
                    {msg.attachments && msg.attachments.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {msg.attachments.map((att, i) => (
                          <span key={i} className="rounded bg-black/5 dark:bg-white/10 px-1.5 py-0.5 text-[10px] font-mono">
                            {att.name}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2 text-[13px] leading-relaxed">
                    {msg.error ? (
                      <div className="rounded-lg border border-red-500/25 bg-red-500/10 p-2.5 text-xs text-red-700 dark:text-red-300 flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{msg.error}</span>
                      </div>
                    ) : msg.harnessSlots && msg.harnessSlots.length > 0 ? (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-[10.5px] font-mono text-neutral-500">
                          <span>
                            {msg.harnessMode === 'handoff'
                              ? 'Harness: Claude (Architect) → ChatGPT (Implementer)'
                              : 'Harness: Claude × ChatGPT Parallel Compare'}
                          </span>
                          {onStageHarnessToCanvas &&
                            msg.harnessSlots.some((s) => s.status === 'done' && s.text.trim()) && (
                              <button
                                type="button"
                                disabled={stagingMsgId === msg.id}
                                onClick={async () => {
                                  setStagingMsgId(msg.id);
                                  try {
                                    await onStageHarnessToCanvas(msg);
                                  } finally {
                                    setStagingMsgId(null);
                                  }
                                }}
                                className="rounded border border-[#2E6F4E]/40 bg-[#2E6F4E]/10 px-2 py-0.5 text-[10px] font-medium text-[#2E6F4E] dark:text-emerald-300 hover:bg-[#2E6F4E]/20"
                              >
                                {stagingMsgId === msg.id ? 'Staging...' : 'Stage to Canvas'}
                              </button>
                            )}
                        </div>
                        {msg.handoffNote && (
                          <div className="rounded border border-[#2E6F4E]/30 bg-[#2E6F4E]/10 px-2 py-1 text-[11px] text-[#2E6F4E] dark:text-emerald-300">
                            {msg.handoffNote}
                          </div>
                        )}
                        <div className="space-y-2">
                          {msg.harnessSlots.map((slot) => (
                            <div key={slot.slot} className={`rounded-lg border p-2.5 text-xs space-y-1.5 ${cardCls}`}>
                              <div className="flex items-center justify-between border-b border-black/[0.06] dark:border-white/10 pb-1">
                                <span className="font-semibold">
                                  {slot.providerLabel}{' '}
                                  <span className={`font-mono text-[10px] font-normal ${mutedCls}`}>({slot.model})</span>
                                </span>
                                <span className="font-mono text-[10px] flex items-center gap-1">
                                  {slot.status === 'streaming' && <Loader2 className="w-3 h-3 animate-spin text-[#2E6F4E]" />}
                                  {slot.status === 'done' && <CheckCircle2 className="w-3 h-3 text-[#2E6F4E]" />}
                                  {slot.status === 'error' && <XCircle className="w-3 h-3 text-red-500" />}
                                  {slot.status === 'pending' && <Clock className="w-3 h-3 text-neutral-400" />}
                                  {slot.status}
                                </span>
                              </div>
                              {slot.error ? (
                                <div className="space-y-1 text-[11px] text-amber-700 dark:text-amber-300">
                                  <div>{slot.error}</div>
                                  <button
                                    type="button"
                                    onClick={onOpenAccountsModal}
                                    className="underline font-medium"
                                  >
                                    Connect CLI or Session Key
                                  </button>
                                </div>
                              ) : (
                                <div className="whitespace-pre-wrap text-[12px] leading-relaxed">
                                  {slot.text || (slot.status === 'pending' ? 'Waiting...' : '')}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div className="whitespace-pre-wrap">{msg.text}</div>
                    )}

                    {msg.artifacts && msg.artifacts.length > 0 && (
                      <div className="space-y-1.5 pt-1">
                        {msg.artifacts.map((art) => (
                          <button
                            key={art.id}
                            type="button"
                            onClick={() => onInspectArtifact(art)}
                            className={`flex w-full items-center justify-between rounded-lg border px-2.5 py-1.5 text-left text-xs hover:border-[#2E6F4E] ${cardCls}`}
                          >
                            <span className="truncate font-medium">{art.title}</span>
                            <span className="font-mono text-[10px] text-neutral-400">
                              {art.sourceApplication} · v{art.version}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}

                    {msg.generativeUi &&
                      msg.generativeUi.map((spec) => (
                        <GenerativeUiRenderer
                          key={spec.id}
                          spec={spec}
                          darkMode={darkMode}
                          onAction={(act, payload) => {
                            if (act === 'form_submit') {
                              onSubmitPrompt(`Apply form inputs for ${spec.title}: ${JSON.stringify(payload.values)}`, 'agent', []);
                            }
                          }}
                        />
                      ))}

                    <div className={`flex items-center gap-3 pt-0.5 text-[10.5px] ${mutedCls}`}>
                      <button
                        type="button"
                        onClick={() => {
                          const prevUser = messages.filter((m) => m.role === 'user').slice(-1)[0];
                          if (prevUser) onRetryRun(prevUser.text);
                        }}
                        className="inline-flex items-center gap-1 hover:text-current"
                      >
                        <RotateCcw className="w-3 h-3" /> Retry / Revise
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}

            {/* Active Live Agent Execution Run */}
            {activeRun && (
              <div className={`rounded-xl border p-3 space-y-2.5 ${cardCls}`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold">
                    {activeRun.status === 'running' || activeRun.status === 'planning' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2E6F4E]" />
                    ) : null}
                    <span>
                      {activeRun.status === 'planning'
                        ? 'Planning DAG tasks...'
                        : activeRun.status === 'paused'
                        ? 'Paused'
                        : activeRun.status === 'waiting_approval'
                        ? 'Awaiting approval'
                        : `Task run · ${activeRun.status}`}
                    </span>
                  </div>
                  {(activeRun.status === 'running' || activeRun.status === 'paused' || activeRun.status === 'planning') && (
                    <div className="flex items-center gap-1">
                      {activeRun.status === 'paused' ? (
                        <button
                          type="button"
                          onClick={() => onControlRun(activeRun.id, 'resume')}
                          title="Resume run"
                          className="rounded border border-black/15 dark:border-white/15 px-1.5 py-0.5 text-[10.5px] hover:bg-black/5 dark:hover:bg-white/10 inline-flex items-center gap-1"
                        >
                          <Play className="w-3 h-3" /> Resume
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onControlRun(activeRun.id, 'pause')}
                          title="Pause run"
                          className="rounded border border-black/15 dark:border-white/15 px-1.5 py-0.5 text-[10.5px] hover:bg-black/5 dark:hover:bg-white/10 inline-flex items-center gap-1"
                        >
                          <Pause className="w-3 h-3" /> Pause
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onControlRun(activeRun.id, 'cancel')}
                        title="Cancel run"
                        className="rounded border border-red-500/30 px-1.5 py-0.5 text-[10.5px] text-red-600 dark:text-red-400 hover:bg-red-500/10 inline-flex items-center gap-1"
                      >
                        <Square className="w-2.5 h-2.5" /> Cancel
                      </button>
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  {activeRun.tasks.map((t) => renderTaskCard(t, activeRun.id))}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Composer Box matching FLORA Ivy rounded surface */}
      <div className="p-3 pt-1">
        {attachments.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-1.5">
            {attachments.map((att, i) => (
              <div key={i} className={`flex items-center gap-1.5 rounded-md border px-2 py-1 text-[10.5px] ${cardCls}`}>
                {att.previewUrl && <img src={att.previewUrl} alt={att.name} className="h-5 w-5 rounded object-cover" />}
                <span className="max-w-[110px] truncate">{att.name}</span>
                <button
                  type="button"
                  onClick={() => setAttachments((prev) => prev.filter((_, idx) => idx !== i))}
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        <form onSubmit={submit} className={`rounded-2xl border p-3 shadow-sm ${cardCls}`}>
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                submit();
              }
            }}
            rows={2}
            placeholder="Describe an idea, or ask for a change..."
            className="w-full resize-none bg-transparent text-[13px] outline-none placeholder:text-neutral-400"
          />
          <div className="mt-1.5 flex items-center justify-between">
            <div className="flex items-center gap-1">
              <input ref={fileInputRef} type="file" multiple className="hidden" onChange={handleFileChange} />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title="Attach file or reference"
                className={`rounded-md p-1.5 hover:bg-black/5 dark:hover:bg-white/10 ${mutedCls}`}
              >
                <Paperclip className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleScreenshot}
                title="Capture canvas screenshot"
                className={`rounded-md p-1.5 hover:bg-black/5 dark:hover:bg-white/10 ${mutedCls}`}
              >
                <Camera className="w-3.5 h-3.5" />
              </button>
              <span className={`ml-1 text-[10.5px] font-mono ${mutedCls}`}>
                {execMode === 'agent'
                  ? 'DAG Agent'
                  : execMode === 'chat'
                  ? 'Direct Stream'
                  : execMode === 'ensemble-parallel'
                  ? 'Claude × ChatGPT'
                  : 'Claude → ChatGPT'}
              </span>
            </div>

            <button
              type="submit"
              className={`flex h-7 w-7 items-center justify-center rounded-full transition-colors ${
                prompt.trim() || attachments.length > 0
                  ? 'bg-[#141715] text-white dark:bg-[#2E6F4E]'
                  : 'bg-neutral-200 text-neutral-500 dark:bg-white/10'
              }`}
            >
              <ArrowUp className="w-3.5 h-3.5" />
            </button>
          </div>
        </form>
      </div>
    </aside>
  );
};
