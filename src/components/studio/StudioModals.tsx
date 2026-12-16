import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AppWindow,
  ArrowLeft,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Circle,
  Copy,
  Download,
  ExternalLink,
  History,
  Key,
  Keyboard,
  Layers,
  Moon,
  Palette,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Share2,
  Shield,
  ShieldCheck,
  Sliders,
  Sparkles,
  Sun,
  Trash2,
  Workflow,
  X,
} from 'lucide-react';
import { downloadArtifactAsset } from '../../lib/studioExport';
import { studioApi } from '../../lib/studioApiClient';
import { BrowserMediaProcessor } from './BrowserMediaProcessor';
import type {
  AgentRunRecord,
  BrandComplianceReport,
  BrandKitConfig,
  BridgeStatusReport,
  CollaborationComment,
  McpServerConfig,
  MemoryRecord,
  MemoryScope,
  PermissionAuditEntry,
  PermissionCapability,
  StudioArtifact,
  StudioProject,
  UniversalProviderStatus,
  WorkflowTemplate,
} from '../../types/studio';
import type { AppAdapterCatalogEntry } from '../../server/appAdapters';
import { Artifact3dViewer } from './Artifact3dViewer';

export type ActiveStudioModal =
  | null
  | 'apps'
  | 'settings'
  | 'brand_kits'
  | 'assets'
  | 'activity'
  | 'workflows'
  | 'accounts'
  | 'share'
  | 'artifact';

export interface StudioSettingsState {
  canvasPattern: 'dots' | 'grid' | 'clean';
  snapToGrid: boolean;
  showWires: boolean;
  showMinimap: boolean;
  autoSave: boolean;
  defaultZoom: number;
}

export const DEFAULT_STUDIO_SETTINGS: StudioSettingsState = {
  canvasPattern: 'dots',
  snapToGrid: true,
  showWires: true,
  showMinimap: true,
  autoSave: true,
  defaultZoom: 0.72,
};

interface StudioModalsProps {
  modal: ActiveStudioModal;
  onClose: () => void;
  darkMode: boolean;
  onToggleTheme?: () => void;
  onBackToEditor?: () => void;
  studioSettings?: StudioSettingsState;
  onUpdateStudioSettings?: (patch: Partial<StudioSettingsState>) => void;
  project: StudioProject;
  // Bridge & Adapters
  bridgeStatus: BridgeStatusReport | null;
  onRefreshBridge: () => void;
  onInitiatePairing: () => Promise<{ pairingCode?: string; error?: string }>;
  onConfirmPairing: (code: string) => Promise<{ ok: boolean; error?: string }>;
  onToggleBridgePerm: (cap: PermissionCapability, val: boolean) => Promise<void>;
  adapters: Array<
    AppAdapterCatalogEntry & {
      installed: boolean;
      running: boolean;
      integrationStatus: string;
      executablePath?: string;
    }
  >;
  mcpServers: McpServerConfig[];
  onRegisterMcp: (payload: { name: string; transport: 'http' | 'stdio'; endpointOrCommand: string }) => Promise<void>;
  onDeleteMcp: (id: string) => Promise<void>;
  auditLogs: PermissionAuditEntry[];
  // Brand Kit
  brandKits: BrandKitConfig[];
  brandReport: BrandComplianceReport | null;
  onSaveBrandKit: (kit: Partial<BrandKitConfig>) => Promise<void>;
  onValidateBrandKit: (kitId: string, overriddenRuleIds?: string[]) => Promise<void>;
  // Memory
  memories: MemoryRecord[];
  onSaveMemory: (mem: Partial<MemoryRecord>) => Promise<void>;
  onDeleteMemory: (id: string) => Promise<void>;
  // Workflows
  workflows: WorkflowTemplate[];
  onRunWorkflow: (wfId: string, inputs: Record<string, unknown>) => Promise<void>;
  // Accounts, Providers & Paid Media
  providers: UniversalProviderStatus[];
  sessionProviderKeys: { openaiApiKey: string; anthropicApiKey: string };
  onUpdateSessionProviderKeys: (keys: { openaiApiKey: string; anthropicApiKey: string }) => void;
  onRefreshProviders: () => void;
  onGeneratePaidMedia: (payload: {
    kind: 'image' | 'audio';
    prompt: string;
    aspectRatio?: string;
    elevenlabsApiKey?: string;
  }) => Promise<void>;
  // Artifact Inspector
  inspectedArtifact: StudioArtifact | null;
  onRestoreVersion: (artifactId: string, version: number) => Promise<void>;
  onOpenNativeFile: (filePath: string) => Promise<void>;
  // Collaboration Share & Comments
  comments: CollaborationComment[];
  onGenerateShareLink: (role: 'editor' | 'viewer') => Promise<void>;
  onAddComment: (payload: { body: string; nodeId?: string; videoTimestampSec?: number }) => Promise<void>;
  onResolveComment: (commentId: string, resolved: boolean) => Promise<void>;
  // Inspector Media Staging & Export
  onStageMediaNode: (payload: { kind: 'image' | 'video'; title: string; mediaUrl: string }) => void;
  // Runs history
  runs: AgentRunRecord[];
  // Live File <-> App Connections
  wsConnected?: boolean;
  syncingNodeIds?: string[];
  onSyncNodeToApp?: (node: import('../../types/studio').StudioCanvasNode, action?: 'connect' | 'sync' | 'execute' | 'push') => Promise<void>;
  onSyncAllFilesToApps?: () => Promise<void>;
}

type StudioHubTab =
  | 'general'
  | 'appearance'
  | 'hotkeys'
  | 'integrations'
  | 'bridge'
  | 'mcp'
  | 'accounts'
  | 'brand_kits'
  | 'workflows'
  | 'assets'
  | 'activity'
  | 'audit';

const STUDIO_HOTKEYS = [
  { label: 'Select / Pointer tool', keys: 'V' },
  { label: 'Hand / Pan tool', keys: 'H' },
  { label: 'Frame tool', keys: 'F' },
  { label: 'Wire / Connect tool', keys: 'W' },
  { label: 'Annotate tool', keys: 'A' },
  { label: 'Temporary pan canvas', keys: 'Space + Drag' },
  { label: 'Undo canvas action', keys: 'Cmd / Ctrl + Z' },
  { label: 'Redo canvas action', keys: 'Cmd / Ctrl + Shift + Z' },
  { label: 'Find nodes on canvas', keys: 'Cmd / Ctrl + F' },
  { label: 'Fit all nodes to screen', keys: 'Cmd / Ctrl + 0' },
  { label: 'Duplicate selected nodes', keys: 'Cmd / Ctrl + D' },
  { label: 'Group selected nodes', keys: 'Cmd / Ctrl + G' },
  { label: 'Delete selected nodes', keys: 'Delete / Backspace' },
  { label: 'Close settings or popup', keys: 'Esc' },
];

function formatIntegrationLabel(status: string, installed: boolean): { text: string; tone: 'ok' | 'accent' | 'muted' } {
  if (installed || status === 'connected') return { text: 'Ready locally', tone: 'ok' };
  if (status === 'plugin_required') return { text: 'Plugin manifest', tone: 'accent' };
  if (status === 'auth_required') return { text: 'Token / MCP', tone: 'muted' };
  if (status === 'bridge_required') return { text: 'Via Bridge', tone: 'muted' };
  return { text: 'Export handoff', tone: 'muted' };
}

function getAppMonogram(name: string): string {
  const clean = name.replace(/^Adobe\s+/i, '').trim();
  const parts = clean.split(/[\s.]+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return clean.slice(0, 2).toUpperCase();
}

const SwitchToggle: React.FC<{
  checked: boolean;
  onChange: () => void;
  disabled?: boolean;
  darkMode: boolean;
  ariaLabel?: string;
}> = ({ checked, onChange, disabled, darkMode, ariaLabel }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={ariaLabel}
    disabled={disabled}
    onClick={onChange}
    className={`w-11 h-6 rounded-full transition-colors p-0.5 flex items-center shrink-0 ${
      disabled ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'
    } ${
      checked
        ? 'bg-[#2E6F4E]'
        : darkMode
        ? 'bg-neutral-700'
        : 'bg-slate-300'
    }`}
  >
    <div
      className={`w-5 h-5 rounded-full bg-white shadow transition-transform ${
        checked ? 'translate-x-5' : 'translate-x-0'
      }`}
    />
  </button>
);

export const StudioModals: React.FC<StudioModalsProps> = ({
  modal,
  onClose,
  darkMode,
  onToggleTheme,
  onBackToEditor,
  studioSettings = DEFAULT_STUDIO_SETTINGS,
  onUpdateStudioSettings,
  project,
  bridgeStatus,
  onRefreshBridge,
  onInitiatePairing,
  onConfirmPairing,
  onToggleBridgePerm,
  adapters,
  mcpServers,
  onRegisterMcp,
  onDeleteMcp,
  auditLogs,
  brandKits,
  brandReport,
  onSaveBrandKit,
  onValidateBrandKit,
  memories,
  onSaveMemory,
  onDeleteMemory,
  workflows,
  onRunWorkflow,
  providers,
  sessionProviderKeys,
  onUpdateSessionProviderKeys,
  onRefreshProviders,
  onGeneratePaidMedia,
  inspectedArtifact,
  onRestoreVersion,
  onOpenNativeFile,
  comments,
  onGenerateShareLink,
  onAddComment,
  onResolveComment,
  onStageMediaNode,
  runs,
  wsConnected = false,
  syncingNodeIds = [],
  onSyncNodeToApp,
  onSyncAllFilesToApps,
}) => {
  const [activeTab, setActiveTab] = useState<StudioHubTab>('general');
  const [railSearch, setRailSearch] = useState('');
  const [appSearch, setAppSearch] = useState('');
  const [appCategory, setAppCategory] = useState<string>('All');
  const [expandedAppId, setExpandedAppId] = useState<string | null>(null);
  const [hotkeySearch, setHotkeySearch] = useState('');

  const [assetsTab, setAssetsTab] = useState<'deliverables' | 'media_lab'>('deliverables');
  const [activityTab, setActivityTab] = useState<'runs' | 'memory'>('runs');

  const [pairingCodeInput, setPairingCodeInput] = useState('');
  const [pairingHint, setPairingHint] = useState<string | null>(null);
  const [mcpForm, setMcpForm] = useState<{ name: string; transport: 'http' | 'stdio'; endpointOrCommand: string }>({
    name: '',
    transport: 'http',
    endpointOrCommand: '',
  });
  const [memForm, setMemForm] = useState<{ scope: MemoryScope; key: string; value: string }>({
    scope: 'project',
    key: '',
    value: '',
  });
  const [wfSearch, setWfSearch] = useState('');
  const [wfCategory, setWfCategory] = useState<string>('All');
  const [selectedWf, setSelectedWf] = useState<WorkflowTemplate | null>(null);
  const [wfInputs, setWfInputs] = useState<Record<string, string>>({});
  const [mediaPrompt, setMediaPrompt] = useState('');
  const [mediaKind, setMediaKind] = useState<'image' | 'audio'>('image');
  const [elevenKey, setElevenKey] = useState('');
  const [commentBody, setCommentBody] = useState('');
  const [shareRole, setShareRole] = useState<'viewer' | 'editor'>('viewer');
  const [overriddenRules, setOverriddenRules] = useState<string[]>([]);
  const [editingKit, setEditingKit] = useState(false);
  const [draftKit, setDraftKit] = useState<BrandKitConfig | null>(null);
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  useEffect(() => {
    setBusyMsg(null);
    setErrMsg(null);
    setRailSearch('');
    if (modal === 'settings') setActiveTab('general');
    else if (modal === 'apps') setActiveTab('integrations');
    else if (modal === 'accounts') setActiveTab('accounts');
    else if (modal === 'brand_kits') setActiveTab('brand_kits');
    else if (modal === 'workflows') setActiveTab('workflows');
    else if (modal === 'assets') setActiveTab('assets');
    else if (modal === 'activity') setActiveTab('activity');
  }, [modal]);

  useEffect(() => {
    if (!modal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modal, onClose]);

  const appCategories = useMemo(
    () => ['All', ...Array.from(new Set(adapters.map((a) => a.category)))],
    [adapters]
  );

  const filteredAdapters = useMemo(() => {
    const q = appSearch.trim().toLowerCase();
    return adapters.filter((a) => {
      const catOk = appCategory === 'All' || a.category === appCategory;
      const qOk =
        !q ||
        a.name.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q) ||
        a.supportedOperations.some((op) => op.toLowerCase().includes(q));
      return catOk && qOk;
    });
  }, [adapters, appCategory, appSearch]);

  const wfCategories = useMemo(
    () => ['All', ...Array.from(new Set(workflows.map((w) => w.category)))],
    [workflows]
  );

  if (!modal) return null;

  // Jotting App Design Tokens (Dark = #06070a / #0a0b0f, Light = #ffffff / #f8fafc)
  const shellCls = darkMode
    ? 'bg-[#06070a] border-white/[0.08] text-neutral-100'
    : 'bg-white border-slate-200/90 text-slate-900';
  const railCls = darkMode
    ? 'bg-[#0a0b0f] border-white/[0.06]'
    : 'bg-slate-50/95 border-slate-200/80';
  const borderCls = darkMode ? 'border-white/[0.06]' : 'border-slate-200/80';
  const divideCls = darkMode ? 'divide-white/[0.06]' : 'divide-slate-200/80';
  const mutedCls = darkMode ? 'text-neutral-400' : 'text-slate-500';
  const subtleSurfaceCls = darkMode ? 'bg-white/[0.03]' : 'bg-slate-50';
  const rowHoverCls = darkMode ? 'hover:bg-white/[0.04]' : 'hover:bg-slate-100/80';
  const inputCls = darkMode
    ? 'border-white/[0.09] bg-white/[0.03] text-neutral-100 placeholder:text-neutral-500 focus:border-white/25'
    : 'border-slate-200 bg-slate-50/70 text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:bg-white';
  const btnGhostCls = darkMode
    ? 'border-white/[0.1] bg-white/[0.03] text-neutral-200 hover:bg-white/[0.08]'
    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-950';
  const btnPrimaryCls = 'bg-[#2E6F4E] text-white hover:bg-[#24593E]';
  const optionCls = darkMode ? 'bg-[#0a0b0f] text-neutral-100' : 'bg-white text-slate-900';

  const activeKit = brandKits.find((b) => b.id === project.brandKitId) || brandKits[0] || null;
  const readyProvidersCount = providers.filter((p) => p.available).length;
  const installedAppsCount = bridgeStatus?.apps?.filter((a) => a.installed).length || 0;

  const railGroups: Array<{
    group: string;
    items: Array<{ id: StudioHubTab; label: string; icon: React.ReactNode; count?: number }>;
  }> = [
    {
      group: 'Options',
      items: [
        { id: 'general', label: 'General & Canvas', icon: <Sliders className="w-3.5 h-3.5" /> },
        { id: 'appearance', label: 'Appearance', icon: <Sun className="w-3.5 h-3.5" /> },
        { id: 'hotkeys', label: 'Hotkeys', icon: <Keyboard className="w-3.5 h-3.5" /> },
      ],
    },
    {
      group: 'Connections',
      items: [
        { id: 'integrations', label: 'Connected Apps', icon: <AppWindow className="w-3.5 h-3.5" />, count: adapters.length },
        { id: 'bridge', label: 'Local Bridge', icon: <Shield className="w-3.5 h-3.5" /> },
        { id: 'mcp', label: 'MCP & CLI', icon: <Layers className="w-3.5 h-3.5" />, count: mcpServers.length },
        { id: 'accounts', label: 'AI Providers', icon: <Key className="w-3.5 h-3.5" />, count: readyProvidersCount },
      ],
    },
    {
      group: 'Workspace',
      items: [
        { id: 'brand_kits', label: 'Brand System', icon: <Palette className="w-3.5 h-3.5" /> },
        { id: 'workflows', label: 'Workflow Library', icon: <Workflow className="w-3.5 h-3.5" />, count: workflows.length },
        { id: 'assets', label: 'Assets & Media', icon: <Download className="w-3.5 h-3.5" />, count: project.artifacts.length },
        { id: 'activity', label: 'Activity & Memory', icon: <Activity className="w-3.5 h-3.5" /> },
        { id: 'audit', label: 'Audit Logs', icon: <ShieldCheck className="w-3.5 h-3.5" />, count: auditLogs.length },
      ],
    },
  ];

  const allTabItems = railGroups.flatMap((g) => g.items);
  const activeTabLabel = allTabItems.find((t) => t.id === activeTab)?.label || 'Settings';
  const normalizedRailQ = railSearch.trim().toLowerCase();

  const capabilityLabels: Record<PermissionCapability, { label: string; desc: string }> = {
    read: { label: 'Read Files', desc: 'Inspect local assets and workspace directories' },
    write: { label: 'Write Artifacts', desc: 'Save exported renders, SVGs, and scripts to disk' },
    execute: { label: 'Run CLI Tools', desc: 'Invoke Blender, FFmpeg, or local render scripts' },
    network: { label: 'Localhost / MCP', desc: 'Connect approved stdio/HTTP MCP servers' },
    app_control: { label: 'App Automation', desc: 'Drive desktop creative plugins and ExtendScript' },
  };

  // ==================== STANDALONE COMPACT JOTTING POPUPS (SHARE & ARTIFACT) ====================
  if (modal === 'share' || modal === 'artifact') {
    const titleLabel =
      modal === 'share'
        ? 'Share & Review'
        : inspectedArtifact
        ? inspectedArtifact.title
        : 'Artifact Inspector';

    return (
      <div
        onClick={onClose}
        className="fixed inset-0 z-[115] bg-black/80 backdrop-blur-md flex items-center justify-center p-2 sm:p-6 select-none"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className={`w-full max-w-2xl max-h-[86vh] rounded-2xl border shadow-[0_24px_80px_rgba(0,0,0,0.65)] flex flex-col overflow-hidden ${shellCls}`}
        >
          {/* Minimalist Jotting Header */}
          <div className={`h-13 px-6 border-b flex items-center justify-between gap-4 shrink-0 ${borderCls}`}>
            <div className={`flex items-center gap-2 text-xs min-w-0 ${mutedCls}`}>
              <span>{modal === 'share' ? 'Collaborate' : 'Inspect'}</span>
              <span aria-hidden="true">/</span>
              <span className={`font-medium truncate ${darkMode ? 'text-neutral-100' : 'text-slate-900'}`}>
                {titleLabel}
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              title="Close (Esc)"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer shrink-0 ${mutedCls} ${rowHoverCls}`}
            >
              <span>Close</span>
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-6 sm:px-8 py-6 space-y-6 text-xs select-text">
            {busyMsg && (
              <div className="px-3.5 py-2.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 flex items-center justify-between gap-2">
                <span>{busyMsg}</span>
                <button type="button" onClick={() => setBusyMsg(null)} className="opacity-70 hover:opacity-100 cursor-pointer">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {modal === 'share' && (
              <div className="space-y-6">
                <div>
                  <h2 className="text-lg font-semibold tracking-tight">Share &amp; Review</h2>
                  <p className={`text-xs mt-1 ${mutedCls}`}>
                    Generate sanitized collaboration links and manage threaded canvas feedback.
                  </p>
                </div>

                <div className={`divide-y border-t ${divideCls} ${borderCls}`}>
                  <div className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-medium">Collaboration link</div>
                      <div className={`text-xs mt-0.5 ${mutedCls}`}>
                        Local disk paths are stripped automatically before sharing.
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <select
                        value={shareRole}
                        onChange={(e) => setShareRole(e.target.value as 'viewer' | 'editor')}
                        className={`rounded-lg border px-2.5 py-1.5 text-xs outline-none ${inputCls}`}
                      >
                        <option value="viewer" className={optionCls}>Viewer (Read + Comments)</option>
                        <option value="editor" className={optionCls}>Editor (Live Sync)</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => onGenerateShareLink(shareRole)}
                        className={`rounded-lg px-3.5 py-1.5 text-xs font-medium cursor-pointer ${btnPrimaryCls}`}
                      >
                        Generate Link
                      </button>
                    </div>
                  </div>

                  {project.shareSlug && (
                    <div className="py-4 flex items-center justify-between gap-3">
                      <span className="font-mono text-xs truncate text-[#2E6F4E] dark:text-emerald-400">
                        /jottinglabs?share={project.shareSlug} ({project.shareRole})
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(`${window.location.origin}/jottinglabs?share=${project.shareSlug}`);
                          setBusyMsg('Copied share link to clipboard.');
                        }}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs cursor-pointer ${btnGhostCls}`}
                      >
                        <Copy className="w-3.5 h-3.5" /> Copy
                      </button>
                    </div>
                  )}

                  <div className="py-4 space-y-3">
                    <div className="text-sm font-medium">Review comments ({comments.length})</div>
                    <div className="flex gap-2">
                      <input
                        value={commentBody}
                        onChange={(e) => setCommentBody(e.target.value)}
                        placeholder="Add review note..."
                        className={`flex-1 rounded-lg border px-3 py-1.5 text-xs outline-none ${inputCls}`}
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          if (!commentBody.trim()) return;
                          await onAddComment({ body: commentBody.trim() });
                          setCommentBody('');
                        }}
                        className={`rounded-lg px-3.5 py-1.5 text-xs font-medium cursor-pointer ${btnPrimaryCls}`}
                      >
                        Post
                      </button>
                    </div>

                    {comments.length > 0 && (
                      <div className={`divide-y border-t mt-2 ${divideCls} ${borderCls}`}>
                        {comments.map((c) => (
                          <div key={c.id} className="py-3 flex items-start justify-between gap-3">
                            <div>
                              <div className="font-medium text-xs">
                                {c.authorName}
                                {typeof c.videoTimestampSec === 'number' && ` · ${c.videoTimestampSec.toFixed(1)}s`}
                              </div>
                              <div className={`mt-0.5 text-xs ${mutedCls}`}>{c.body}</div>
                            </div>
                            <button
                              type="button"
                              onClick={() => onResolveComment(c.id, !c.resolved)}
                              className={`rounded-lg border px-2.5 py-1 text-[11px] cursor-pointer ${
                                c.resolved ? 'border-emerald-600/35 text-[#2E6F4E] dark:text-emerald-400' : btnGhostCls
                              }`}
                            >
                              {c.resolved ? 'Resolved' : 'Resolve'}
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {modal === 'artifact' && inspectedArtifact && (
              <div className="space-y-6">
                <div>
                  <h2 className="text-lg font-semibold tracking-tight">{inspectedArtifact.title}</h2>
                  <p className={`text-xs mt-1 ${mutedCls}`}>
                    {inspectedArtifact.sourceApplication} · {inspectedArtifact.kind} · v{inspectedArtifact.version}
                  </p>
                </div>

                {inspectedArtifact.kind === 'model3d' && (
                  <Artifact3dViewer
                    title={inspectedArtifact.title}
                    modelUrl={inspectedArtifact.url}
                    specJson={inspectedArtifact.content}
                    height={280}
                  />
                )}

                {inspectedArtifact.content && (
                  <pre className={`max-h-64 overflow-auto rounded-xl border p-4 font-mono text-[11px] leading-relaxed whitespace-pre-wrap ${borderCls} ${subtleSurfaceCls}`}>
                    {inspectedArtifact.content}
                  </pre>
                )}

                <div className={`divide-y border-t ${divideCls} ${borderCls}`}>
                  <div className="py-3 text-sm font-medium">Version history</div>
                  {inspectedArtifact.versions.map((v) => (
                    <div key={v.version} className="py-3 flex items-center justify-between gap-4">
                      <div>
                        <div className="font-medium text-xs">v{v.version} · {v.summary}</div>
                        <div className={`text-[11px] mt-0.5 ${mutedCls}`}>
                          {v.createdBy} · {new Date(v.createdAt).toLocaleString()}
                        </div>
                      </div>
                      {v.version !== inspectedArtifact.version && (
                        <button
                          type="button"
                          onClick={() => onRestoreVersion(inspectedArtifact.id, v.version)}
                          className={`rounded-lg border px-2.5 py-1 text-xs cursor-pointer ${btnGhostCls}`}
                        >
                          Restore
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void downloadArtifactAsset(inspectedArtifact)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer ${btnGhostCls}`}
                  >
                    <Download className="w-3.5 h-3.5" /> Download Asset
                  </button>
                  {inspectedArtifact.fileLocation && (
                    <button
                      type="button"
                      onClick={() => onOpenNativeFile(inspectedArtifact.fileLocation!)}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${btnPrimaryCls}`}
                    >
                      <ExternalLink className="w-3.5 h-3.5" /> Open in {inspectedArtifact.sourceApplication}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ==================== UNIFIED JOTTING-STYLE TWO-COLUMN SETTINGS & STUDIO HUB ====================
  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[115] bg-black/80 backdrop-blur-md flex items-center justify-center p-2 sm:p-6 select-none"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-5xl h-[88vh] max-h-[820px] rounded-2xl border shadow-[0_24px_80px_rgba(0,0,0,0.65)] flex flex-col md:flex-row overflow-hidden ${shellCls}`}
      >
        {/* Minimalist Left Navigation Rail (Matches Jotting UserSettingsModal & JottingSettingsModal) */}
        <aside className={`hidden md:flex w-60 shrink-0 flex-col border-r p-4 ${railCls}`}>
          <div className="px-2 pt-1 pb-3 flex items-center justify-between">
            <span className="text-[13px] font-semibold tracking-tight">Settings</span>
            <span className={`text-[11px] font-mono ${mutedCls}`}>Studio</span>
          </div>

          {/* Rail Filter */}
          <div className="relative mb-4">
            <Search className={`w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none ${mutedCls}`} />
            <input
              type="text"
              value={railSearch}
              onChange={(e) => setRailSearch(e.target.value)}
              placeholder="Filter..."
              className={`w-full pl-8 pr-2.5 py-1.5 rounded-lg border text-xs outline-none transition-colors ${inputCls}`}
            />
          </div>

          {/* Categorized Vertical Navigation */}
          <nav className="flex-1 space-y-4 overflow-y-auto no-scrollbar pr-0.5">
            {railGroups.map((grp) => {
              const visibleItems = grp.items.filter(
                (t) => !normalizedRailQ || t.label.toLowerCase().includes(normalizedRailQ)
              );
              if (visibleItems.length === 0) return null;
              return (
                <div key={grp.group} className="space-y-0.5">
                  <span className={`text-[10.5px] font-semibold tracking-wide px-2.5 py-1 block ${mutedCls}`}>
                    {grp.group}
                  </span>
                  {visibleItems.map((tab) => {
                    const isActive = activeTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setActiveTab(tab.id)}
                        className={`w-full px-2.5 py-1.5 rounded-lg text-[12.5px] flex items-center justify-between gap-2 transition-colors whitespace-nowrap cursor-pointer ${
                          isActive
                            ? darkMode
                              ? 'bg-white/[0.08] text-white font-medium'
                              : 'bg-slate-200/80 text-slate-950 font-medium'
                            : `${mutedCls} ${rowHoverCls}`
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0 truncate">
                          <span className={isActive ? (darkMode ? 'text-white' : 'text-slate-900') : mutedCls}>
                            {tab.icon}
                          </span>
                          <span className="truncate">{tab.label}</span>
                        </span>
                        {typeof tab.count === 'number' && (
                          <span className={`font-mono text-[10.5px] tabular-nums ${mutedCls}`}>{tab.count}</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </nav>

          {/* Quiet Bridge & Provider Rail Footer (Matches UserSettingsModal Storage Footer) */}
          <div className={`pt-4 mt-4 border-t space-y-3 ${borderCls}`}>
            <div className="px-1 space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className={mutedCls}>Local Bridge</span>
                <span
                  className={`font-mono tabular-nums ${
                    bridgeStatus?.authorized ? 'text-[#2E6F4E] dark:text-emerald-400' : mutedCls
                  }`}
                >
                  {bridgeStatus?.authorized ? 'Ready' : bridgeStatus?.running ? 'Pairing' : 'Offline'}
                </span>
              </div>
              <div className={`w-full h-1 rounded-full overflow-hidden ${darkMode ? 'bg-white/[0.07]' : 'bg-slate-200'}`}>
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    bridgeStatus?.authorized
                      ? 'bg-[#2E6F4E]'
                      : bridgeStatus?.running
                      ? 'bg-amber-500'
                      : darkMode
                      ? 'bg-neutral-600'
                      : 'bg-slate-400'
                  }`}
                  style={{
                    width: bridgeStatus?.authorized ? '100%' : bridgeStatus?.running ? '55%' : '18%',
                  }}
                />
              </div>
              <div className={`flex items-center justify-between text-[11px] ${mutedCls}`}>
                <span className="font-mono tabular-nums">{installedAppsCount} local apps</span>
                <button
                  type="button"
                  onClick={() => setActiveTab('bridge')}
                  className={`hover:underline cursor-pointer ${darkMode ? 'text-neutral-300' : 'text-slate-700'}`}
                >
                  Configure
                </button>
              </div>
            </div>

            <div className={`flex items-center justify-between px-1 pt-2 border-t text-xs ${borderCls} ${mutedCls}`}>
              <button
                type="button"
                onClick={() => setActiveTab('hotkeys')}
                className="inline-flex items-center gap-1.5 hover:text-current transition-colors cursor-pointer"
              >
                <Keyboard className="w-3.5 h-3.5" />
                <span>Hotkeys</span>
              </button>
              {onBackToEditor && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onBackToEditor();
                  }}
                  className="inline-flex items-center gap-1.5 hover:text-current transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Jottings</span>
                </button>
              )}
            </div>
          </div>
        </aside>

        {/* Right Main Settings Viewport */}
        <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
          {/* Minimalist Breadcrumb Top Bar (Matches UserSettingsModal) */}
          <div className={`h-13 px-5 sm:px-8 border-b flex items-center justify-between gap-4 shrink-0 ${borderCls}`}>
            <div className={`flex items-center gap-2 text-xs min-w-0 ${mutedCls}`}>
              <span>Settings</span>
              <span aria-hidden="true">/</span>
              <span className={`font-medium truncate ${darkMode ? 'text-neutral-100' : 'text-slate-900'}`}>
                {activeTabLabel}
              </span>
            </div>

            <button
              type="button"
              onClick={onClose}
              title="Close Settings (Esc)"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer whitespace-nowrap shrink-0 ${mutedCls} ${rowHoverCls}`}
            >
              <span>Close</span>
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Mobile Horizontal Navigation Strip */}
          <div className={`md:hidden px-4 py-2 border-b flex items-center gap-1 overflow-x-auto no-scrollbar shrink-0 ${railCls}`}>
            {allTabItems.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    isActive
                      ? darkMode
                        ? 'bg-white/[0.08] text-white font-medium'
                        : 'bg-slate-200/80 text-slate-950 font-medium'
                      : mutedCls
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Scrollable Content Canvas */}
          <div className="flex-1 overflow-y-auto custom-scrollbar select-text">
            <div className="max-w-3xl mx-auto px-5 sm:px-10 py-7 sm:py-9 space-y-7 text-xs">
              {(errMsg || busyMsg) && (
                <div
                  className={`px-3.5 py-2.5 rounded-lg border text-xs flex items-center justify-between gap-2 ${
                    errMsg
                      ? 'border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-200'
                      : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-200'
                  }`}
                >
                  <span>{errMsg || busyMsg}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setErrMsg(null);
                      setBusyMsg(null);
                    }}
                    className="opacity-70 hover:opacity-100 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* ==================== 1. GENERAL & CANVAS ==================== */}
              {activeTab === 'general' && (
                <div className="space-y-6">
                  <div>
                    <h2 className="text-lg font-semibold tracking-tight">General &amp; Canvas</h2>
                    <p className={`text-xs mt-1 ${mutedCls}`}>
                      Configure spatial board behavior, snapping precision, and workspace persistence.
                    </p>
                  </div>

                  <div className={`divide-y border-t ${divideCls} ${borderCls}`}>
                    <div className="py-4 flex items-center justify-between gap-4">
                      <div>
                        <div className="text-sm font-medium">Auto-save canvas changes</div>
                        <div className={`text-xs mt-0.5 ${mutedCls}`}>
                          Automatically persist node layouts, edges, and edits to your studio store.
                        </div>
                      </div>
                      <SwitchToggle
                        checked={studioSettings.autoSave}
                        onChange={() => onUpdateStudioSettings?.({ autoSave: !studioSettings.autoSave })}
                        darkMode={darkMode}
                        ariaLabel="Auto-save canvas changes"
                      />
                    </div>

                    <div className="py-4 flex items-center justify-between gap-4">
                      <div>
                        <div className="text-sm font-medium">Snap nodes to alignment guides</div>
                        <div className={`text-xs mt-0.5 ${mutedCls}`}>
                          Align dragged frames and cards automatically with nearby edges.
                        </div>
                      </div>
                      <SwitchToggle
                        checked={studioSettings.snapToGrid}
                        onChange={() => onUpdateStudioSettings?.({ snapToGrid: !studioSettings.snapToGrid })}
                        darkMode={darkMode}
                        ariaLabel="Snap nodes to alignment guides"
                      />
                    </div>

                    <div className="py-4 flex items-center justify-between gap-4">
                      <div>
                        <div className="text-sm font-medium">Show node connections</div>
                        <div className={`text-xs mt-0.5 ${mutedCls}`}>
                          Display Bezier data-flow wires between linked cards and briefs.
                        </div>
                      </div>
                      <SwitchToggle
                        checked={studioSettings.showWires}
                        onChange={() => onUpdateStudioSettings?.({ showWires: !studioSettings.showWires })}
                        darkMode={darkMode}
                        ariaLabel="Show node connections"
                      />
                    </div>

                    <div className="py-4 flex items-center justify-between gap-4">
                      <div>
                        <div className="text-sm font-medium">Canvas minimap</div>
                        <div className={`text-xs mt-0.5 ${mutedCls}`}>
                          Show the bird&apos;s-eye spatial map at the bottom-right corner.
                        </div>
                      </div>
                      <SwitchToggle
                        checked={studioSettings.showMinimap}
                        onChange={() => onUpdateStudioSettings?.({ showMinimap: !studioSettings.showMinimap })}
                        darkMode={darkMode}
                        ariaLabel="Canvas minimap"
                      />
                    </div>

                    <div className="py-4 flex items-center justify-between gap-4">
                      <div>
                        <div className="text-sm font-medium">Default board zoom</div>
                        <div className={`text-xs mt-0.5 ${mutedCls}`}>
                          Initial magnification when loading projects or showcases.
                        </div>
                      </div>
                      <select
                        value={String(studioSettings.defaultZoom)}
                        onChange={(e) => onUpdateStudioSettings?.({ defaultZoom: Number(e.target.value) })}
                        className={`rounded-lg border px-3 py-1.5 text-xs outline-none cursor-pointer ${inputCls}`}
                      >
                        <option value="0.6" className={optionCls}>60%</option>
                        <option value="0.72" className={optionCls}>72% (Balanced)</option>
                        <option value="0.9" className={optionCls}>90%</option>
                        <option value="1" className={optionCls}>100%</option>
                      </select>
                    </div>

                    <div className="py-4 flex items-center justify-between gap-4">
                      <div>
                        <div className="text-sm font-medium">Desktop Bridge companion</div>
                        <div className={`text-xs mt-0.5 ${mutedCls}`}>
                          {bridgeStatus?.authorized
                            ? `Connected on 127.0.0.1:43118 with ${installedAppsCount} detected desktop apps.`
                            : 'Pair the local loopback daemon for native Blender, Photoshop, and CLI automation.'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTab('bridge')}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer shrink-0 ${btnGhostCls}`}
                      >
                        Manage Bridge
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* ==================== 2. APPEARANCE ==================== */}
              {activeTab === 'appearance' && (
                <div className="space-y-6">
                  <div>
                    <h2 className="text-lg font-semibold tracking-tight">Appearance</h2>
                    <p className={`text-xs mt-1 ${mutedCls}`}>
                      Customize the studio surface theme and canvas background grid style.
                    </p>
                  </div>

                  <div className={`divide-y border-t ${divideCls} ${borderCls}`}>
                    <div className="py-4 flex items-center justify-between gap-4">
                      <div>
                        <div className="text-sm font-medium">Base color scheme</div>
                        <div className={`text-xs mt-0.5 ${mutedCls}`}>
                          Synchronized cleanly between the Jotting editor and JottingLabs studio.
                        </div>
                      </div>
                      <div className={`flex items-center gap-1 rounded-lg border p-1 ${borderCls} ${subtleSurfaceCls}`}>
                        <button
                          type="button"
                          onClick={() => {
                            if (darkMode) onToggleTheme?.();
                          }}
                          className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium cursor-pointer transition-colors ${
                            !darkMode ? btnPrimaryCls : `${mutedCls} ${rowHoverCls}`
                          }`}
                        >
                          <Sun className="w-3.5 h-3.5" /> Light
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (!darkMode) onToggleTheme?.();
                          }}
                          className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium cursor-pointer transition-colors ${
                            darkMode ? btnPrimaryCls : `${mutedCls} ${rowHoverCls}`
                          }`}
                        >
                          <Moon className="w-3.5 h-3.5" /> Dark
                        </button>
                      </div>
                    </div>

                    <div className="py-4 flex items-center justify-between gap-4">
                      <div>
                        <div className="text-sm font-medium">Canvas backdrop pattern</div>
                        <div className={`text-xs mt-0.5 ${mutedCls}`}>
                          Choose dot matrix, architectural grid lines, or a clean solid canvas.
                        </div>
                      </div>
                      <div className={`flex items-center gap-1 rounded-lg border p-1 ${borderCls} ${subtleSurfaceCls}`}>
                        {(['dots', 'grid', 'clean'] as const).map((pattern) => {
                          const active = studioSettings.canvasPattern === pattern;
                          return (
                            <button
                              key={pattern}
                              type="button"
                              onClick={() => onUpdateStudioSettings?.({ canvasPattern: pattern })}
                              className={`rounded-md px-3 py-1 text-xs font-medium capitalize cursor-pointer transition-colors ${
                                active ? btnPrimaryCls : `${mutedCls} ${rowHoverCls}`
                              }`}
                            >
                              {pattern}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* ==================== 3. HOTKEYS ==================== */}
              {activeTab === 'hotkeys' && (
                <div className="space-y-6">
                  <div>
                    <h2 className="text-lg font-semibold tracking-tight">Hotkeys</h2>
                    <p className={`text-xs mt-1 ${mutedCls}`}>
                      Keyboard shortcuts across canvas tools, selection, and navigation.
                    </p>
                  </div>

                  <div className="relative">
                    <Search className={`w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 ${mutedCls}`} />
                    <input
                      value={hotkeySearch}
                      onChange={(e) => setHotkeySearch(e.target.value)}
                      placeholder="Filter hotkeys..."
                      className={`w-full rounded-lg border pl-8 pr-3 py-1.5 text-xs outline-none ${inputCls}`}
                    />
                  </div>

                  <div className={`divide-y border-t ${divideCls} ${borderCls}`}>
                    {STUDIO_HOTKEYS.filter(
                      (h) =>
                        !hotkeySearch.trim() ||
                        h.label.toLowerCase().includes(hotkeySearch.toLowerCase()) ||
                        h.keys.toLowerCase().includes(hotkeySearch.toLowerCase())
                    ).map((hk) => (
                      <div key={hk.label} className="py-3 flex items-center justify-between gap-4">
                        <span className="text-sm font-medium">{hk.label}</span>
                        <kbd
                          className={`rounded-md border px-2 py-0.5 font-mono text-[11px] tabular-nums ${borderCls} ${subtleSurfaceCls}`}
                        >
                          {hk.keys}
                        </kbd>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* ==================== 4. CONNECTED APPS ==================== */}
              {activeTab === 'integrations' && (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-semibold tracking-tight">Connected Apps &amp; Live Files</h2>
                      <p className={`text-xs mt-1 ${mutedCls}`}>
                        {adapters.length} creative tools · WebSocket room {wsConnected ? 'connected (/ws/studio)' : 'connecting...'}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {onSyncAllFilesToApps && (
                        <button
                          type="button"
                          onClick={() => void onSyncAllFilesToApps()}
                          disabled={syncingNodeIds.length > 0}
                          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer disabled:opacity-60 ${btnPrimaryCls}`}
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${syncingNodeIds.length > 0 ? 'animate-spin' : ''}`} />
                          <span>Sync All Files</span>
                        </button>
                      )}
                      {!bridgeStatus?.authorized && (
                        <button
                          type="button"
                          onClick={() => setActiveTab('bridge')}
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer ${btnGhostCls}`}
                        >
                          Pair Local Bridge <ArrowUpRight className="w-3.5 h-3.5 text-[#2E6F4E]" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Active Canvas Files -> Real-Time App Channels */}
                  <div className={`rounded-xl border overflow-hidden ${borderCls}`}>
                    <div className={`flex items-center justify-between px-3.5 py-2.5 border-b text-xs font-medium ${borderCls} ${subtleSurfaceCls}`}>
                      <span>Project Files Connected to Realtime Apps</span>
                      <span className={`font-mono text-[11px] ${wsConnected ? 'text-[#2E6F4E] dark:text-emerald-400' : mutedCls}`}>
                        {wsConnected ? 'WS /ws/studio Live' : 'Reconnecting WS...'}
                      </span>
                    </div>
                    <div className={`divide-y ${divideCls}`}>
                      {project.nodes
                        .filter((n) => n.kind !== 'frame')
                        .map((fileNode) => {
                          const conn = fileNode.liveAppConnection;
                          const isBusy = syncingNodeIds.includes(fileNode.id);
                          return (
                            <div key={fileNode.id} className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 text-xs">
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2">
                                  <span
                                    className={`h-2 w-2 rounded-full shrink-0 ${
                                      conn?.status === 'synced'
                                        ? 'bg-emerald-500'
                                        : wsConnected
                                        ? 'bg-emerald-400/75'
                                        : 'bg-amber-400'
                                    }`}
                                  />
                                  <span className="font-medium truncate">{fileNode.title}</span>
                                  <span className={`font-mono text-[10.5px] ${mutedCls}`}>
                                    → {conn?.appName || fileNode.sourceApplication || fileNode.kind}
                                  </span>
                                </div>
                                <div className={`mt-0.5 pl-4 font-mono text-[10.5px] truncate ${mutedCls}`}>
                                  {conn?.lastOutput || conn?.channel || 'Ready for live WebSocket & adapter sync'}
                                </div>
                              </div>
                              {onSyncNodeToApp && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    void onSyncNodeToApp(fileNode, fileNode.kind === 'code' ? 'execute' : 'sync')
                                  }
                                  className={`shrink-0 inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium cursor-pointer disabled:opacity-60 ${btnGhostCls}`}
                                >
                                  <RefreshCw className={`w-3 h-3 ${isBusy ? 'animate-spin' : ''}`} />
                                  <span>{fileNode.kind === 'code' ? 'Run & Sync' : conn ? 'Re-sync' : 'Connect'}</span>
                                </button>
                              )}
                            </div>
                          );
                        })}
                    </div>
                  </div>

                  <div className="relative">
                    <Search className={`w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 ${mutedCls}`} />
                    <input
                      value={appSearch}
                      onChange={(e) => setAppSearch(e.target.value)}
                      placeholder="Filter apps by name or capability (e.g. Blender, Figma, SVG, render)..."
                      className={`w-full rounded-lg border pl-8 pr-3 py-1.5 text-xs outline-none ${inputCls}`}
                    />
                  </div>

                  <div className={`flex items-center gap-1 overflow-x-auto pb-1 border-b ${borderCls}`}>
                    {appCategories.map((cat) => {
                      const active = appCategory === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setAppCategory(cat)}
                          className={`whitespace-nowrap shrink-0 px-2.5 py-1.5 text-xs font-medium border-b-2 -mb-[5px] transition-colors cursor-pointer ${
                            active
                              ? 'border-[#2E6F4E] text-current'
                              : `border-transparent ${mutedCls} hover:text-current`
                          }`}
                        >
                          {cat}
                        </button>
                      );
                    })}
                  </div>

                  <div className={`divide-y border-t ${divideCls} ${borderCls}`}>
                    {filteredAdapters.map((app) => {
                      const statusMeta = formatIntegrationLabel(app.integrationStatus, app.installed);
                      const isExpanded = expandedAppId === app.id;
                      return (
                        <div key={app.id} className="py-3.5">
                          <div
                            onClick={() => setExpandedAppId(isExpanded ? null : app.id)}
                            className="flex items-start justify-between gap-4 cursor-pointer"
                          >
                            <div className="flex items-start gap-3 min-w-0">
                              <div
                                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border font-mono text-[11px] font-semibold ${borderCls} ${subtleSurfaceCls}`}
                              >
                                {getAppMonogram(app.name)}
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="text-sm font-medium truncate">{app.name}</span>
                                  <span className={`text-[11px] ${mutedCls}`}>· {app.category}</span>
                                </div>
                                <div className={`text-xs mt-0.5 ${mutedCls}`}>
                                  {app.supportedOperations[0]}
                                </div>
                              </div>
                            </div>
                            <span
                              className={`shrink-0 text-[11px] font-medium pt-0.5 ${
                                statusMeta.tone === 'ok'
                                  ? 'text-[#2E6F4E] dark:text-emerald-400'
                                  : statusMeta.tone === 'accent'
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : mutedCls
                              }`}
                            >
                              {statusMeta.text}
                            </span>
                          </div>

                          {isExpanded && (
                            <div className={`mt-3 ml-12 pl-3 border-l space-y-2 text-xs ${borderCls}`}>
                              <div className={mutedCls}>{app.notes}</div>
                              {app.supportedOperations.length > 1 && (
                                <ul className="space-y-1">
                                  {app.supportedOperations.slice(1).map((op, i) => (
                                    <li key={i} className="flex items-start gap-1.5 text-[11.5px]">
                                      <Check className="w-3.5 h-3.5 text-[#2E6F4E] shrink-0 mt-0.5" />
                                      <span>{op}</span>
                                    </li>
                                  ))}
                                </ul>
                              )}
                              {app.adapterFiles.length > 0 && (
                                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                  {app.adapterFiles.map((filePath) => (
                                    <button
                                      key={filePath}
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        navigator.clipboard?.writeText(filePath);
                                        setBusyMsg(`Copied adapter path: ${filePath}`);
                                      }}
                                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[10.5px] cursor-pointer ${btnGhostCls}`}
                                    >
                                      <Copy className="w-2.5 h-2.5" /> {filePath.split('/').pop()}
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* ==================== 5. LOCAL BRIDGE ==================== */}
              {activeTab === 'bridge' && (
                <div className="space-y-6">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-semibold tracking-tight">Local Bridge &amp; Security</h2>
                      <p className={`text-xs mt-1 ${mutedCls}`}>
                        Loopback <span className="font-mono">127.0.0.1:43118</span> companion for native Blender, Photoshop, and ExtendScript tools.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          void studioApi
                            .downloadBridgeBundle()
                            .then(() => setBusyMsg('Downloaded bridge setup script.'))
                            .catch((err: any) => setBusyMsg(err?.message || 'Download failed.'));
                        }}
                        className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${btnPrimaryCls}`}
                      >
                        <Download className="w-3.5 h-3.5" /> Setup Script
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText('npm run bridge:start');
                          setBusyMsg('Copied `npm run bridge:start` command.');
                        }}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium cursor-pointer ${btnGhostCls}`}
                      >
                        <Copy className="w-3.5 h-3.5" /> Copy CLI
                      </button>
                      <button
                        type="button"
                        onClick={onRefreshBridge}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium cursor-pointer ${btnGhostCls}`}
                      >
                        <RefreshCw className="w-3.5 h-3.5" /> Probe
                      </button>
                    </div>
                  </div>

                  {/* Pipeline Checklist Strip */}
                  <div className={`grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x rounded-xl border ${borderCls} ${divideCls} ${subtleSurfaceCls}`}>
                    {[
                      { label: 'Installed', ok: Boolean(bridgeStatus?.installed) },
                      { label: 'Running', ok: Boolean(bridgeStatus?.running) },
                      { label: 'Paired', ok: Boolean(bridgeStatus?.paired) },
                      { label: 'Authorized', ok: Boolean(bridgeStatus?.authorized) },
                    ].map((step) => (
                      <div key={step.label} className="flex items-center justify-between px-3.5 py-2.5">
                        <span className="font-medium text-xs">{step.label}</span>
                        {step.ok ? (
                          <CheckCircle2 className="w-4 h-4 text-[#2E6F4E]" />
                        ) : (
                          <Circle className={`w-4 h-4 ${mutedCls} opacity-45`} />
                        )}
                      </div>
                    ))}
                  </div>

                  {!bridgeStatus?.authorized && (
                    <div className={`flex flex-wrap items-center gap-2 rounded-xl border p-3.5 ${borderCls} ${subtleSurfaceCls}`}>
                      <button
                        type="button"
                        onClick={async () => {
                          setErrMsg(null);
                          const r = await onInitiatePairing();
                          if (r.error) setErrMsg(r.error);
                          else setPairingHint(`Pairing code issued: ${r.pairingCode}`);
                        }}
                        className={`rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${btnPrimaryCls}`}
                      >
                        Initiate Pairing
                      </button>
                      <input
                        value={pairingCodeInput}
                        onChange={(e) => setPairingCodeInput(e.target.value)}
                        placeholder="6-digit code"
                        className={`w-36 rounded-lg border px-2.5 py-1.5 font-mono text-xs outline-none ${inputCls}`}
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          setErrMsg(null);
                          const r = await onConfirmPairing(pairingCodeInput);
                          if (!r.ok) setErrMsg(r.error || 'Pairing failed');
                          else {
                            setPairingHint('Bridge paired and authorized.');
                            setPairingCodeInput('');
                          }
                        }}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer ${btnGhostCls}`}
                      >
                        Verify Code
                      </button>
                      {pairingHint && (
                        <span className="text-xs font-mono text-[#2E6F4E] dark:text-emerald-400">{pairingHint}</span>
                      )}
                    </div>
                  )}

                  <div className={`divide-y border-t ${divideCls} ${borderCls}`}>
                    {(['read', 'write', 'execute', 'network', 'app_control'] as PermissionCapability[]).map((cap) => {
                      const enabled = Boolean(bridgeStatus?.permissions?.[cap]);
                      const info = capabilityLabels[cap];
                      return (
                        <div key={cap} className="py-4 flex items-center justify-between gap-4">
                          <div>
                            <div className="text-sm font-medium">{info.label}</div>
                            <div className={`text-xs mt-0.5 ${mutedCls}`}>{info.desc}</div>
                          </div>
                          <SwitchToggle
                            checked={enabled}
                            disabled={!bridgeStatus?.authorized}
                            onChange={() => onToggleBridgePerm(cap, !enabled)}
                            darkMode={darkMode}
                            ariaLabel={info.label}
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* ==================== 6. MCP & CLI ==================== */}
              {activeTab === 'mcp' && (
                <div className="space-y-6">
                  <div>
                    <h2 className="text-lg font-semibold tracking-tight">MCP &amp; CLI Harnesses</h2>
                    <p className={`text-xs mt-1 ${mutedCls}`}>
                      Connect external MCP tool servers or expose this workspace to Claude Code and Codex.
                    </p>
                  </div>

                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-medium">Register MCP server</span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {[
                          { name: 'GitHub', transport: 'stdio' as const, endpointOrCommand: 'npx -y @modelcontextprotocol/server-github' },
                          { name: 'Linear', transport: 'http' as const, endpointOrCommand: 'https://mcp.linear.app/sse' },
                          { name: 'Notion', transport: 'http' as const, endpointOrCommand: 'https://mcp.notion.com/mcp' },
                          { name: 'Filesystem', transport: 'stdio' as const, endpointOrCommand: 'npx -y @modelcontextprotocol/server-filesystem .' },
                        ].map((preset) => (
                          <button
                            key={preset.name}
                            type="button"
                            onClick={() => setMcpForm({ ...preset, name: `${preset.name} MCP` })}
                            className={`rounded-md border px-2 py-0.5 text-[11px] cursor-pointer ${btnGhostCls}`}
                          >
                            + {preset.name}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                      <input
                        value={mcpForm.name}
                        onChange={(e) => setMcpForm({ ...mcpForm, name: e.target.value })}
                        placeholder="Server name"
                        className={`sm:col-span-3 rounded-lg border px-2.5 py-1.5 text-xs outline-none ${inputCls}`}
                      />
                      <select
                        value={mcpForm.transport}
                        onChange={(e) => setMcpForm({ ...mcpForm, transport: e.target.value as 'http' | 'stdio' })}
                        className={`sm:col-span-3 rounded-lg border px-2.5 py-1.5 text-xs outline-none ${inputCls}`}
                      >
                        <option value="http" className={optionCls}>HTTPS RPC</option>
                        <option value="stdio" className={optionCls}>Local stdio</option>
                      </select>
                      <input
                        value={mcpForm.endpointOrCommand}
                        onChange={(e) => setMcpForm({ ...mcpForm, endpointOrCommand: e.target.value })}
                        placeholder={mcpForm.transport === 'http' ? 'https://mcp.example.com/sse' : 'npx -y @modelcontextprotocol/...'}
                        className={`sm:col-span-4 rounded-lg border px-2.5 py-1.5 font-mono text-[11px] outline-none ${inputCls}`}
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          setErrMsg(null);
                          try {
                            await onRegisterMcp(mcpForm);
                            setMcpForm({ name: '', transport: 'http', endpointOrCommand: '' });
                            setBusyMsg('MCP server discovered and registered.');
                          } catch (err: any) {
                            setErrMsg(err?.message || 'MCP registration failed');
                          }
                        }}
                        className={`sm:col-span-2 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${btnPrimaryCls}`}
                      >
                        Connect
                      </button>
                    </div>
                  </div>

                  {mcpServers.length > 0 && (
                    <div className={`divide-y border-t ${divideCls} ${borderCls}`}>
                      {mcpServers.map((s) => (
                        <div key={s.id} className="py-3 flex items-center justify-between gap-4">
                          <div>
                            <div className="text-sm font-medium">{s.name}</div>
                            <div className={`text-xs font-mono mt-0.5 ${mutedCls}`}>
                              {s.transport} · {s.discoveredTools.length} tools · {s.status}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => onDeleteMcp(s.id)}
                            className="text-rose-500 hover:opacity-80 p-1.5 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className={`border-t pt-5 space-y-3 ${borderCls}`}>
                    <div className="text-sm font-medium">Workspace MCP Endpoint</div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className={`rounded-xl border p-3.5 space-y-1.5 ${borderCls} ${subtleSurfaceCls}`}>
                        <div className="flex items-center justify-between font-medium text-xs">
                          <span>Claude Code CLI</span>
                          <button
                            type="button"
                            onClick={() => {
                              const cmd = `claude mcp add --transport http jottinglabs ${window.location.origin}/api/studio/mcp`;
                              navigator.clipboard?.writeText(cmd);
                              setBusyMsg('Copied Claude Code MCP command.');
                            }}
                            className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] cursor-pointer ${rowHoverCls}`}
                          >
                            <Copy className="w-3 h-3" /> Copy
                          </button>
                        </div>
                        <pre className={`overflow-x-auto font-mono text-[10.5px] ${mutedCls}`}>
                          {`claude mcp add --transport http jottinglabs ${typeof window !== 'undefined' ? window.location.origin : ''}/api/studio/mcp`}
                        </pre>
                      </div>
                      <div className={`rounded-xl border p-3.5 space-y-1.5 ${borderCls} ${subtleSurfaceCls}`}>
                        <div className="flex items-center justify-between font-medium text-xs">
                          <span>ChatGPT Codex Config</span>
                          <button
                            type="button"
                            onClick={() => {
                              const toml = `[mcp_servers.jottinglabs]\nurl = "${window.location.origin}/api/studio/mcp"`;
                              navigator.clipboard?.writeText(toml);
                              setBusyMsg('Copied Codex MCP TOML.');
                            }}
                            className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] cursor-pointer ${rowHoverCls}`}
                          >
                            <Copy className="w-3 h-3" /> Copy
                          </button>
                        </div>
                        <pre className={`overflow-x-auto font-mono text-[10.5px] ${mutedCls}`}>
                          {`[mcp_servers.jottinglabs]\nurl = "${typeof window !== 'undefined' ? window.location.origin : ''}/api/studio/mcp"`}
                        </pre>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* ==================== 7. AI PROVIDERS & MEDIA ==================== */}
              {activeTab === 'accounts' && (
                <div className="space-y-6">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-semibold tracking-tight">AI Providers &amp; Media</h2>
                      <p className={`text-xs mt-1 ${mutedCls}`}>
                        Manage connected model harnesses, browser session keys, and media generators.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={onRefreshProviders}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium cursor-pointer ${btnGhostCls}`}
                    >
                      <RefreshCw className="w-3.5 h-3.5" /> Refresh
                    </button>
                  </div>

                  <div className={`divide-y border-t ${divideCls} ${borderCls}`}>
                    {providers.map((p) => (
                      <div key={p.id} className="py-3.5 flex items-start justify-between gap-4">
                        <div className="min-w-0">
                          <div className="text-sm font-medium">{p.name}</div>
                          <div className={`text-xs mt-0.5 ${mutedCls}`}>{p.statusReason}</div>
                        </div>
                        <span
                          className={`shrink-0 text-xs font-medium ${
                            p.available ? 'text-[#2E6F4E] dark:text-emerald-400' : mutedCls
                          }`}
                        >
                          {p.available ? 'Connected' : 'Setup required'}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className={`border-t pt-5 space-y-3 ${borderCls}`}>
                    <div>
                      <div className="text-sm font-medium">Session API Keys (BYOK)</div>
                      <div className={`text-xs mt-0.5 ${mutedCls}`}>
                        Stored in browser session memory only; never written to server storage.
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <label className="space-y-1 block">
                        <span className="font-medium text-xs">Anthropic API Key</span>
                        <input
                          type="password"
                          value={sessionProviderKeys.anthropicApiKey}
                          onChange={(e) =>
                            onUpdateSessionProviderKeys({ ...sessionProviderKeys, anthropicApiKey: e.target.value })
                          }
                          placeholder="sk-ant-..."
                          className={`w-full rounded-lg border px-2.5 py-1.5 font-mono text-xs outline-none ${inputCls}`}
                        />
                      </label>
                      <label className="space-y-1 block">
                        <span className="font-medium text-xs">OpenAI API Key</span>
                        <input
                          type="password"
                          value={sessionProviderKeys.openaiApiKey}
                          onChange={(e) =>
                            onUpdateSessionProviderKeys({ ...sessionProviderKeys, openaiApiKey: e.target.value })
                          }
                          placeholder="sk-..."
                          className={`w-full rounded-lg border px-2.5 py-1.5 font-mono text-xs outline-none ${inputCls}`}
                        />
                      </label>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onRefreshProviders();
                          setBusyMsg('Provider session status refreshed.');
                        }}
                        className={`rounded-lg px-3.5 py-1.5 text-xs font-medium cursor-pointer ${btnPrimaryCls}`}
                      >
                        Apply Session Keys
                      </button>
                      {(sessionProviderKeys.openaiApiKey || sessionProviderKeys.anthropicApiKey) && (
                        <button
                          type="button"
                          onClick={() => {
                            onUpdateSessionProviderKeys({ openaiApiKey: '', anthropicApiKey: '' });
                            setBusyMsg('Cleared session keys.');
                          }}
                          className={`rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer ${btnGhostCls}`}
                        >
                          Clear Keys
                        </button>
                      )}
                    </div>
                  </div>

                  <div className={`border-t pt-5 space-y-3 ${borderCls}`}>
                    <div className="flex items-center gap-1.5 text-sm font-medium">
                      <Sparkles className="w-4 h-4 text-[#2E6F4E]" /> Generative Media
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <select
                        value={mediaKind}
                        onChange={(e) => setMediaKind(e.target.value as 'image' | 'audio')}
                        className={`rounded-lg border px-2.5 py-1.5 text-xs outline-none ${inputCls}`}
                      >
                        <option value="image" className={optionCls}>Image (Gemini · ~$0.03)</option>
                        <option value="audio" className={optionCls}>Voiceover (ElevenLabs)</option>
                      </select>
                      <input
                        value={mediaPrompt}
                        onChange={(e) => setMediaPrompt(e.target.value)}
                        placeholder="Describe visual reference or narration..."
                        className={`flex-1 rounded-lg border px-2.5 py-1.5 text-xs outline-none ${inputCls}`}
                      />
                    </div>
                    {mediaKind === 'audio' && (
                      <input
                        type="password"
                        value={elevenKey}
                        onChange={(e) => setElevenKey(e.target.value)}
                        placeholder="ElevenLabs API key (session only)"
                        className={`w-full rounded-lg border px-2.5 py-1.5 text-xs outline-none ${inputCls}`}
                      />
                    )}
                    <button
                      type="button"
                      onClick={async () => {
                        setErrMsg(null);
                        setBusyMsg('Confirming credit estimate and generating...');
                        try {
                          await onGeneratePaidMedia({
                            kind: mediaKind,
                            prompt: mediaPrompt,
                            elevenlabsApiKey: elevenKey || undefined,
                          });
                          setBusyMsg('Generated asset added to canvas.');
                          setMediaPrompt('');
                        } catch (err: any) {
                          setBusyMsg(null);
                          setErrMsg(err?.message || 'Media generation failed.');
                        }
                      }}
                      className={`rounded-lg px-3.5 py-1.5 text-xs font-medium cursor-pointer ${btnPrimaryCls}`}
                    >
                      Generate onto Canvas
                    </button>
                  </div>
                </div>
              )}

              {/* ==================== 8. BRAND SYSTEM ==================== */}
              {activeTab === 'brand_kits' && (
                <div className="space-y-6">
                  {activeKit ? (
                    <>
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <h2 className="text-lg font-semibold tracking-tight">{activeKit.name}</h2>
                          <p className={`text-xs mt-1 ${mutedCls}`}>{activeKit.tagline}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              if (!editingKit) {
                                setDraftKit(JSON.parse(JSON.stringify(activeKit)));
                                setEditingKit(true);
                              } else {
                                setEditingKit(false);
                              }
                            }}
                            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer ${btnGhostCls}`}
                          >
                            <Pencil className="w-3.5 h-3.5" /> {editingKit ? 'Cancel' : 'Edit Kit'}
                          </button>
                          <button
                            type="button"
                            onClick={() => onValidateBrandKit(activeKit.id, overriddenRules)}
                            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${btnPrimaryCls}`}
                          >
                            <ShieldCheck className="w-3.5 h-3.5" /> Validate Canvas
                          </button>
                        </div>
                      </div>

                      {editingKit && draftKit ? (
                        <div className={`space-y-4 border-t pt-4 ${borderCls}`}>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <label className="space-y-1 block">
                              <span className="font-medium text-xs">Brand Name</span>
                              <input
                                value={draftKit.name}
                                onChange={(e) => setDraftKit({ ...draftKit, name: e.target.value })}
                                className={`w-full rounded-lg border px-2.5 py-1.5 text-xs outline-none ${inputCls}`}
                              />
                            </label>
                            <label className="space-y-1 block">
                              <span className="font-medium text-xs">Tagline</span>
                              <input
                                value={draftKit.tagline}
                                onChange={(e) => setDraftKit({ ...draftKit, tagline: e.target.value })}
                                className={`w-full rounded-lg border px-2.5 py-1.5 text-xs outline-none ${inputCls}`}
                              />
                            </label>
                          </div>

                          <div className="space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="font-medium text-xs">Palette Swatches</span>
                              <button
                                type="button"
                                onClick={() =>
                                  setDraftKit({
                                    ...draftKit,
                                    palette: [...draftKit.palette, { name: 'Accent Color', hex: '#2E6F4E', role: 'accent' }],
                                  })
                                }
                                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] cursor-pointer ${btnGhostCls}`}
                              >
                                <Plus className="w-3 h-3" /> Add Swatch
                              </button>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              {draftKit.palette.map((sw, idx) => (
                                <div key={idx} className={`flex items-center gap-1.5 rounded-lg border p-1.5 ${borderCls}`}>
                                  <input
                                    type="color"
                                    value={/^#[0-9a-fA-F]{6}$/.test(sw.hex) ? sw.hex : '#2E6F4E'}
                                    onChange={(e) => {
                                      const next = [...draftKit.palette];
                                      next[idx] = { ...next[idx], hex: e.target.value };
                                      setDraftKit({ ...draftKit, palette: next });
                                    }}
                                    className="h-6 w-6 shrink-0 cursor-pointer rounded border-0 bg-transparent p-0"
                                  />
                                  <input
                                    value={sw.name}
                                    onChange={(e) => {
                                      const next = [...draftKit.palette];
                                      next[idx] = { ...next[idx], name: e.target.value };
                                      setDraftKit({ ...draftKit, palette: next });
                                    }}
                                    className={`min-w-0 flex-1 rounded border px-2 py-1 text-xs outline-none ${inputCls}`}
                                  />
                                  <input
                                    value={sw.hex}
                                    onChange={(e) => {
                                      const next = [...draftKit.palette];
                                      next[idx] = { ...next[idx], hex: e.target.value };
                                      setDraftKit({ ...draftKit, palette: next });
                                    }}
                                    className={`w-20 rounded border px-1.5 py-1 font-mono text-[11px] outline-none ${inputCls}`}
                                  />
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setDraftKit({
                                        ...draftKit,
                                        palette: draftKit.palette.filter((_, pIdx) => pIdx !== idx),
                                      })
                                    }
                                    className="p-1 text-rose-500 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ))}
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <label className="space-y-1 block">
                              <span className="font-medium text-xs">Display Font</span>
                              <input
                                value={draftKit.typography.displayFont}
                                onChange={(e) =>
                                  setDraftKit({
                                    ...draftKit,
                                    typography: { ...draftKit.typography, displayFont: e.target.value },
                                  })
                                }
                                className={`w-full rounded-lg border px-2.5 py-1.5 text-xs outline-none ${inputCls}`}
                              />
                            </label>
                            <label className="space-y-1 block">
                              <span className="font-medium text-xs">Body Font</span>
                              <input
                                value={draftKit.typography.bodyFont}
                                onChange={(e) =>
                                  setDraftKit({
                                    ...draftKit,
                                    typography: { ...draftKit.typography, bodyFont: e.target.value },
                                  })
                                }
                                className={`w-full rounded-lg border px-2.5 py-1.5 text-xs outline-none ${inputCls}`}
                              />
                            </label>
                            <label className="space-y-1 block">
                              <span className="font-medium text-xs">Min Size (px)</span>
                              <input
                                type="number"
                                min={10}
                                max={24}
                                value={draftKit.typography.minBodySizePx}
                                onChange={(e) =>
                                  setDraftKit({
                                    ...draftKit,
                                    typography: { ...draftKit.typography, minBodySizePx: Number(e.target.value) || 14 },
                                  })
                                }
                                className={`w-full rounded-lg border px-2.5 py-1.5 font-mono text-xs outline-none ${inputCls}`}
                              />
                            </label>
                          </div>

                          <div className="flex justify-end">
                            <button
                              type="button"
                              onClick={async () => {
                                await onSaveBrandKit(draftKit);
                                setEditingKit(false);
                                setBusyMsg('Saved Brand Kit updates.');
                              }}
                              className={`rounded-lg px-4 py-1.5 text-xs font-medium cursor-pointer ${btnPrimaryCls}`}
                            >
                              Save Changes
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                            {activeKit.palette.map((sw, idx) => (
                              <div key={idx} className="space-y-1.5">
                                <div
                                  className={`h-14 w-full rounded-xl border ${borderCls}`}
                                  style={{ backgroundColor: sw.hex }}
                                />
                                <div className="font-medium text-xs truncate">{sw.name}</div>
                                <div className={`font-mono text-[10.5px] ${mutedCls}`}>
                                  {sw.hex} {sw.forbidden ? '· Forbidden' : `· ${sw.role}`}
                                </div>
                              </div>
                            ))}
                          </div>

                          <div className={`grid grid-cols-1 sm:grid-cols-2 gap-6 border-t pt-5 ${borderCls}`}>
                            <div className="space-y-1.5">
                              <div className="font-medium text-sm">Typography</div>
                              <div className={mutedCls}>
                                Display: <span className="text-current font-medium">{activeKit.typography.displayFont}</span>
                              </div>
                              <div className={mutedCls}>
                                Body: <span className="text-current font-medium">{activeKit.typography.bodyFont}</span> (min{' '}
                                {activeKit.typography.minBodySizePx}px)
                              </div>
                            </div>
                            <div className="space-y-1.5">
                              <div className="font-medium text-sm">Direction &amp; Tone</div>
                              <div className={mutedCls}>{activeKit.photographyGuidelines}</div>
                              <div className={mutedCls}>Tone: {activeKit.toneOfVoice}</div>
                            </div>
                          </div>
                        </>
                      )}

                      {brandReport && (
                        <div className={`border-t pt-5 space-y-2.5 ${borderCls}`}>
                          <div className="flex items-center justify-between font-semibold">
                            <span>Compliance Result</span>
                            <span className={`font-mono ${brandReport.passed ? 'text-[#2E6F4E]' : 'text-amber-600'}`}>
                              {brandReport.score}% · {brandReport.passed ? 'PASSED' : 'REVIEW'}
                            </span>
                          </div>
                          {brandReport.violations.map((v) => (
                            <div
                              key={v.id}
                              className="flex items-start justify-between gap-3 rounded-lg border border-amber-500/25 bg-amber-500/8 px-3 py-2"
                            >
                              <div>
                                <div className="font-medium">
                                  {v.rule}: {v.message}
                                </div>
                                <div className={mutedCls}>Fix: {v.proposedCorrection}</div>
                              </div>
                              {!v.overridden && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const next = [...overriddenRules, v.id];
                                    setOverriddenRules(next);
                                    void onValidateBrandKit(activeKit.id, next);
                                  }}
                                  className={`shrink-0 rounded-md border px-2 py-1 text-[11px] cursor-pointer ${btnGhostCls}`}
                                >
                                  Override
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="space-y-4">
                      <div>
                        <h2 className="text-lg font-semibold tracking-tight">Brand System</h2>
                        <p className={`text-xs mt-1 ${mutedCls}`}>Create a canonical palette &amp; typography kit for this board.</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onSaveBrandKit({ name: 'New Studio Brand Kit' })}
                        className={`rounded-lg px-3.5 py-1.5 text-xs font-medium cursor-pointer ${btnPrimaryCls}`}
                      >
                        Create Brand Kit
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* ==================== 9. WORKFLOW LIBRARY ==================== */}
              {activeTab === 'workflows' && (
                <div className="space-y-5">
                  {selectedWf ? (
                    <div className="space-y-5">
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <h2 className="text-lg font-semibold tracking-tight">{selectedWf.name}</h2>
                          <p className={`text-xs mt-1 ${mutedCls}`}>{selectedWf.description}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSelectedWf(null)}
                          className={`whitespace-nowrap shrink-0 rounded-lg border px-2.5 py-1 text-xs cursor-pointer ${btnGhostCls}`}
                        >
                          All Workflows
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {selectedWf.inputs.map((inp) => (
                          <label key={inp.key} className="block space-y-1">
                            <span className="font-medium text-xs">{inp.label}</span>
                            {inp.type === 'select' && inp.options ? (
                              <select
                                value={wfInputs[inp.key] ?? inp.defaultValue ?? inp.options[0]}
                                onChange={(e) => setWfInputs({ ...wfInputs, [inp.key]: e.target.value })}
                                className={`w-full rounded-lg border px-2.5 py-1.5 text-xs outline-none ${inputCls}`}
                              >
                                {inp.options.map((o) => (
                                  <option key={o} value={o} className={optionCls}>
                                    {o}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <input
                                value={wfInputs[inp.key] ?? inp.defaultValue ?? ''}
                                onChange={(e) => setWfInputs({ ...wfInputs, [inp.key]: e.target.value })}
                                className={`w-full rounded-lg border px-2.5 py-1.5 text-xs outline-none ${inputCls}`}
                              />
                            )}
                          </label>
                        ))}
                      </div>

                      <div className="space-y-1.5">
                        <div className={`text-xs font-medium ${mutedCls}`}>Execution Pipeline</div>
                        <div className="flex flex-wrap gap-1.5">
                          {selectedWf.steps.map((st, idx) => (
                            <span key={st.id} className={`rounded-md border px-2.5 py-1 text-xs ${borderCls} ${subtleSurfaceCls}`}>
                              {idx + 1}. {st.title}
                            </span>
                          ))}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={async () => {
                          await onRunWorkflow(selectedWf.id, wfInputs);
                          onClose();
                        }}
                        className={`rounded-lg px-4 py-2 text-xs font-medium cursor-pointer ${btnPrimaryCls}`}
                      >
                        Run Pipeline on Canvas
                      </button>
                    </div>
                  ) : (
                    <>
                      <div>
                        <h2 className="text-lg font-semibold tracking-tight">Workflow Library</h2>
                        <p className={`text-xs mt-1 ${mutedCls}`}>
                          {workflows.length} curated multi-app DAG pipelines ready to stage onto the canvas.
                        </p>
                      </div>

                      <div className="relative">
                        <Search className={`w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 ${mutedCls}`} />
                        <input
                          value={wfSearch}
                          onChange={(e) => setWfSearch(e.target.value)}
                          placeholder="Search workflows across 3D, Brand Design, Video, and Code..."
                          className={`w-full rounded-lg border pl-8 pr-3 py-1.5 text-xs outline-none ${inputCls}`}
                        />
                      </div>

                      <div className={`flex items-center gap-1 overflow-x-auto pb-1 border-b ${borderCls}`}>
                        {wfCategories.map((cat) => (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => setWfCategory(cat)}
                            className={`whitespace-nowrap shrink-0 px-2.5 py-1.5 text-xs font-medium border-b-2 -mb-[5px] transition-colors cursor-pointer ${
                              wfCategory === cat
                                ? 'border-[#2E6F4E] text-current'
                                : `border-transparent ${mutedCls} hover:text-current`
                            }`}
                          >
                            {cat}
                          </button>
                        ))}
                      </div>

                      <div className={`divide-y border-t ${divideCls} ${borderCls}`}>
                        {workflows
                          .filter((w) => {
                            const catOk = wfCategory === 'All' || w.category === wfCategory;
                            const q = wfSearch.trim().toLowerCase();
                            return catOk && (!q || w.name.toLowerCase().includes(q) || w.description.toLowerCase().includes(q));
                          })
                          .map((wf) => (
                            <button
                              key={wf.id}
                              type="button"
                              onClick={() => {
                                setSelectedWf(wf);
                                const defaults: Record<string, string> = {};
                                wf.inputs.forEach((i) => {
                                  if (i.defaultValue) defaults[i.key] = i.defaultValue;
                                });
                                setWfInputs(defaults);
                              }}
                              className={`group w-full py-3.5 px-1 text-left transition-colors cursor-pointer flex items-start justify-between gap-4 ${rowHoverCls}`}
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="text-sm font-medium">{wf.name}</span>
                                  <span className={`text-[11px] ${mutedCls}`}>
                                    · {wf.category} · {wf.steps.length} steps
                                  </span>
                                </div>
                                <p className={`mt-0.5 text-xs ${mutedCls}`}>{wf.description}</p>
                              </div>
                              <ArrowUpRight className="w-4 h-4 shrink-0 opacity-0 group-hover:opacity-100 text-[#2E6F4E] transition-opacity mt-0.5" />
                            </button>
                          ))}
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* ==================== 10. ASSETS & MEDIA LAB ==================== */}
              {activeTab === 'assets' && (
                <div className="space-y-5">
                  <div>
                    <h2 className="text-lg font-semibold tracking-tight">Assets &amp; Media Lab</h2>
                    <p className={`text-xs mt-1 ${mutedCls}`}>
                      Versioned project deliverables and in-browser frame extraction / video trimming.
                    </p>
                  </div>

                  <div className={`flex items-center gap-1 border-b pb-1 ${borderCls}`}>
                    {(
                      [
                        { id: 'deliverables', label: `Project Deliverables (${project.artifacts.length})` },
                        { id: 'media_lab', label: 'Browser Media Lab (Frame & Trim)' },
                      ] as const
                    ).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setAssetsTab(t.id)}
                        className={`whitespace-nowrap shrink-0 px-2.5 py-1.5 text-xs font-medium border-b-2 -mb-[5px] transition-colors cursor-pointer ${
                          assetsTab === t.id
                            ? 'border-[#2E6F4E] text-current'
                            : `border-transparent ${mutedCls} hover:text-current`
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>

                  {assetsTab === 'media_lab' ? (
                    <BrowserMediaProcessor
                      videoNodes={project.nodes.filter((n) => n.kind === 'video' && Boolean(n.mediaUrl))}
                      onStageFrameToCanvas={({ title, dataUrl }) =>
                        onStageMediaNode({ kind: 'image', title, mediaUrl: dataUrl })
                      }
                      onStageTrimmedClipToCanvas={({ title, dataUrl }) =>
                        onStageMediaNode({ kind: 'video', title, mediaUrl: dataUrl })
                      }
                      darkMode={darkMode}
                    />
                  ) : project.artifacts.length === 0 ? (
                    <div className={`py-10 text-center ${mutedCls}`}>No artifacts exported yet in this board.</div>
                  ) : (
                    <div className={`divide-y border-t ${divideCls} ${borderCls}`}>
                      {project.artifacts.map((art) => (
                        <div key={art.id} className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-sm font-medium truncate">{art.title}</div>
                            <div className={`text-xs mt-0.5 ${mutedCls}`}>
                              {art.sourceApplication} · {art.kind} · v{art.version} ·{' '}
                              {art.editableNativeFormat ? 'Editable Source' : 'Rendered Preview'}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void downloadArtifactAsset(art)}
                              className={`rounded-lg border px-2.5 py-1 text-xs inline-flex items-center gap-1 cursor-pointer ${btnGhostCls}`}
                            >
                              <Download className="w-3.5 h-3.5" /> Export
                            </button>
                            {art.fileLocation && (
                              <button
                                type="button"
                                onClick={() => onOpenNativeFile(art.fileLocation!)}
                                className={`rounded-lg border px-2.5 py-1 text-xs inline-flex items-center gap-1 cursor-pointer ${btnGhostCls}`}
                              >
                                <ExternalLink className="w-3.5 h-3.5" /> Open App
                              </button>
                            )}
                            {art.versions.length > 1 && (
                              <button
                                type="button"
                                onClick={() => onRestoreVersion(art.id, Math.max(1, art.version - 1))}
                                className={`rounded-lg border px-2.5 py-1 text-xs inline-flex items-center gap-1 cursor-pointer ${btnGhostCls}`}
                              >
                                <History className="w-3.5 h-3.5" /> Undo v{art.version}
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* ==================== 11. ACTIVITY & SCOPED MEMORY ==================== */}
              {activeTab === 'activity' && (
                <div className="space-y-5">
                  <div>
                    <h2 className="text-lg font-semibold tracking-tight">Activity &amp; Memory</h2>
                    <p className={`text-xs mt-1 ${mutedCls}`}>
                      Execution runs and persistent scoped workspace rules.
                    </p>
                  </div>

                  <div className={`flex items-center gap-1 border-b pb-1 ${borderCls}`}>
                    {(
                      [
                        { id: 'runs', label: `Execution Runs (${runs.length})` },
                        { id: 'memory', label: `Scoped Memory (${memories.length})` },
                      ] as const
                    ).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setActivityTab(t.id)}
                        className={`whitespace-nowrap shrink-0 px-2.5 py-1.5 text-xs font-medium border-b-2 -mb-[5px] transition-colors cursor-pointer ${
                          activityTab === t.id
                            ? 'border-[#2E6F4E] text-current'
                            : `border-transparent ${mutedCls} hover:text-current`
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>

                  {activityTab === 'runs' ? (
                    runs.length === 0 ? (
                      <div className={`py-10 text-center ${mutedCls}`}>
                        No agent runs started in this project yet. Prompt the AI assistant on the right to begin.
                      </div>
                    ) : (
                      <div className={`divide-y border-t ${divideCls} ${borderCls}`}>
                        {runs.map((r) => (
                          <div key={r.id} className="py-3.5 flex items-center justify-between gap-4">
                            <div className="min-w-0">
                              <div className="text-sm font-medium truncate">{r.objective}</div>
                              <div className={`text-xs mt-0.5 ${mutedCls}`}>
                                {r.tasks.length} steps · {r.providerId}
                              </div>
                            </div>
                            <span className="shrink-0 font-mono text-[11px] uppercase text-[#2E6F4E] dark:text-emerald-400">
                              {r.status}
                            </span>
                          </div>
                        ))}
                      </div>
                    )
                  ) : (
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                        <select
                          value={memForm.scope}
                          onChange={(e) => setMemForm({ ...memForm, scope: e.target.value as MemoryScope })}
                          className={`sm:col-span-2 rounded-lg border px-2 py-1.5 text-xs outline-none ${inputCls}`}
                        >
                          <option value="project" className={optionCls}>Project</option>
                          <option value="brand" className={optionCls}>Brand</option>
                          <option value="user" className={optionCls}>User</option>
                          <option value="session" className={optionCls}>Session</option>
                        </select>
                        <input
                          value={memForm.key}
                          onChange={(e) => setMemForm({ ...memForm, key: e.target.value })}
                          placeholder="Rule key"
                          className={`sm:col-span-3 rounded-lg border px-2.5 py-1.5 text-xs outline-none ${inputCls}`}
                        />
                        <input
                          value={memForm.value}
                          onChange={(e) => setMemForm({ ...memForm, value: e.target.value })}
                          placeholder="Persistent rule or preference..."
                          className={`sm:col-span-5 rounded-lg border px-2.5 py-1.5 text-xs outline-none ${inputCls}`}
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            if (!memForm.key.trim() || !memForm.value.trim()) return;
                            await onSaveMemory({ ...memForm, projectId: project.id, source: 'User Memory Entry' });
                            setMemForm({ scope: 'project', key: '', value: '' });
                          }}
                          className={`sm:col-span-2 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${btnPrimaryCls}`}
                        >
                          Save
                        </button>
                      </div>

                      <div className={`divide-y border-t ${divideCls} ${borderCls}`}>
                        {memories.map((m) => (
                          <div key={m.id} className="py-3 flex items-start justify-between gap-3">
                            <div>
                              <span className="font-mono text-[10.5px] uppercase text-[#2E6F4E] dark:text-emerald-400 mr-2">{m.scope}</span>
                              <span className="font-semibold text-xs">{m.key}:</span>{' '}
                              <span className={`text-xs ${mutedCls}`}>{m.value}</span>
                            </div>
                            <button type="button" onClick={() => onDeleteMemory(m.id)} className="text-rose-500 p-1 cursor-pointer">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* ==================== 12. AUDIT LOGS ==================== */}
              {activeTab === 'audit' && (
                <div className="space-y-5">
                  <div>
                    <h2 className="text-lg font-semibold tracking-tight">Audit Logs</h2>
                    <p className={`text-xs mt-1 ${mutedCls}`}>
                      Session permission decisions for Bridge, file automation, and MCP tool calls.
                    </p>
                  </div>

                  {auditLogs.length === 0 ? (
                    <div className={`py-10 text-center ${mutedCls}`}>
                      No privileged Bridge or MCP tool executions logged in this session yet.
                    </div>
                  ) : (
                    <div className={`divide-y border-t ${divideCls} ${borderCls}`}>
                      {auditLogs.map((l) => (
                        <div key={l.id} className="py-3 flex items-center justify-between gap-4 font-mono text-xs">
                          <div className="min-w-0">
                            <div className="font-medium text-current truncate">{l.toolId}</div>
                            <div className={`text-[11px] truncate ${mutedCls}`}>{l.summary}</div>
                          </div>
                          <span className="shrink-0 text-[11px] uppercase text-[#2E6F4E] dark:text-emerald-400">
                            {l.decision}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
