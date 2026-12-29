import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import html2canvas from 'html2canvas';
import {
  StudioLeftSidebar,
  type LeftSidebarSection,
} from './studio/StudioLeftSidebar';
import { StudioTopBar, type CanvasToolMode } from './studio/StudioTopBar';
import { InfiniteCanvasBoard } from './studio/InfiniteCanvasBoard';
import {
  StudioAssistantPanel,
  type AssistantChatMessage,
  type AssistantExecMode,
} from './studio/StudioAssistantPanel';
import {
  DEFAULT_STUDIO_SETTINGS,
  StudioModals,
  type ActiveStudioModal,
  type StudioSettingsState,
} from './studio/StudioModals';
import { studioApi } from '../lib/studioApiClient';
import { ensureSupabaseInitialized, supabase } from '../lib/supabase';
import {
  confirmBridgePairing,
  getSavedBridgeConfig,
  initiateBridgePairing,
  openNativeFileViaBridge,
  probeLocalBridge,
  updateBridgePermissions,
} from '../lib/localBridgeClient';
import type {
  AgentRunRecord,
  AnnotationContextPayload,
  BrandComplianceReport,
  BrandKitConfig,
  BridgeStatusReport,
  CollaborationComment,
  McpServerConfig,
  MemoryRecord,
  PermissionAuditEntry,
  PermissionCapability,
  StudioArtifact,
  StudioCanvasNode,
  StudioProject,
  StudioWireEdge,
  UniversalProviderKind,
  UniversalProviderStatus,
  WorkflowTemplate,
} from '../types/studio';
import type { AppAdapterCatalogEntry } from '../server/appAdapters';
import { useAppTheme } from '../context/ThemeContext';
import {
  createFallbackStarterProject,
  createMinimalVectorEmblemUrl,
  createShowcaseBoardPreset,
} from '../lib/studioShowcaseData';

export interface JottingLabsStudioProps {
  onBackToEditor?: () => void;
  onReady?: () => void;
  morphRevealActive?: boolean;
  isMorphDissolving?: boolean;
  isMorphStaged?: boolean;
}

const FALLBACK_STARTER_PROJECT: StudioProject = createFallbackStarterProject();

export const JottingLabsStudio: React.FC<JottingLabsStudioProps> = ({
  onBackToEditor,
  onReady,
  morphRevealActive,
  isMorphDissolving,
  isMorphStaged,
}) => {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const boardRef = useRef<HTMLDivElement | null>(null);
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;
  const hasSignaledReadyRef = useRef(false);
  const [bootstrapDone, setBootstrapDone] = useState(false);

  // Core studio workspace data (hydrated immediately from localStorage cache if available)
  const [projects, setProjects] = useState<StudioProject[]>(() => {
    try {
      const cached = typeof window !== 'undefined' ? window.localStorage.getItem('jl_studio_projects_v1') : null;
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return [FALLBACK_STARTER_PROJECT];
  });
  const [activeProjectId, setActiveProjectId] = useState<string>(() => {
    try {
      const cached = typeof window !== 'undefined' ? window.localStorage.getItem('jl_studio_projects_v1') : null;
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed[0]?.id) return parsed[0].id;
      }
    } catch {}
    return FALLBACK_STARTER_PROJECT.id;
  });
  const [brandKits, setBrandKits] = useState<BrandKitConfig[]>([]);
  const [brandReport, setBrandReport] = useState<BrandComplianceReport | null>(null);
  const [memories, setMemories] = useState<MemoryRecord[]>([]);
  const [workflows, setWorkflows] = useState<WorkflowTemplate[]>([]);
  const [providers, setProviders] = useState<UniversalProviderStatus[]>([
    {
      id: 'gemini',
      name: 'Gemini (Workspace Server)',
      authMode: 'server-env',
      available: true,
      statusReason: 'Checking server provider status...',
      models: ['gemini-4-hydrogen'],
      defaultModel: 'gemini-4-hydrogen',
      capabilities: {
        streaming: true,
        structuredOutputs: true,
        toolCalling: true,
        multimodalInput: true,
        continuation: true,
        cancellation: true,
        modelSelection: true,
        usageLimitDetection: true,
        subscriptionBacked: false,
      },
    },
  ]);
  const [selectedProviderId, setSelectedProviderId] = useState<UniversalProviderKind>('gemini');
  const [selectedModel, setSelectedModel] = useState<string>('gemini-4-hydrogen');
  const [sessionProviderKeys, setSessionProviderKeys] = useState<{ openaiApiKey: string; anthropicApiKey: string }>(() => {
    try {
      const raw = typeof window !== 'undefined' ? window.sessionStorage.getItem('jl_session_provider_keys') : null;
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          openaiApiKey: typeof parsed?.openaiApiKey === 'string' ? parsed.openaiApiKey : '',
          anthropicApiKey: typeof parsed?.anthropicApiKey === 'string' ? parsed.anthropicApiKey : '',
        };
      }
    } catch {}
    return { openaiApiKey: '', anthropicApiKey: '' };
  });

  const handleUpdateSessionProviderKeys = useCallback((next: { openaiApiKey: string; anthropicApiKey: string }) => {
    setSessionProviderKeys(next);
    try {
      if (typeof window !== 'undefined') {
        if (!next.openaiApiKey && !next.anthropicApiKey) {
          window.sessionStorage.removeItem('jl_session_provider_keys');
        } else {
          window.sessionStorage.setItem('jl_session_provider_keys', JSON.stringify(next));
        }
      }
    } catch {}
  }, []);

  // Bridge, Adapters, MCP, Audit
  const [bridgeStatus, setBridgeStatus] = useState<BridgeStatusReport | null>(null);
  const [adapters, setAdapters] = useState<
    Array<AppAdapterCatalogEntry & { installed: boolean; running: boolean; integrationStatus: string; executablePath?: string }>
  >([]);
  const [mcpServers, setMcpServers] = useState<McpServerConfig[]>([]);
  const [auditLogs, setAuditLogs] = useState<PermissionAuditEntry[]>([]);

  // Layout & UI state
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [leftWidth, setLeftWidth] = useState(244);
  const [assistantCollapsed, setAssistantCollapsed] = useState(false);
  const [assistantWidth, setAssistantWidth] = useState(370);
  const { theme, toggleTheme } = useAppTheme();
  const darkMode = theme === 'dark';
  const [studioSettings, setStudioSettings] = useState<StudioSettingsState>(() => {
    try {
      const raw = typeof window !== 'undefined' ? window.localStorage.getItem('jl_studio_settings_v1') : null;
      if (raw) return { ...DEFAULT_STUDIO_SETTINGS, ...JSON.parse(raw) };
    } catch {}
    return DEFAULT_STUDIO_SETTINGS;
  });

  const handleUpdateStudioSettings = useCallback((patch: Partial<StudioSettingsState>) => {
    setStudioSettings((prev) => {
      const next = { ...prev, ...patch };
      try {
        window.localStorage.setItem('jl_studio_settings_v1', JSON.stringify(next));
      } catch {}
      if (typeof patch.defaultZoom === 'number') {
        setZoom(patch.defaultZoom);
      }
      return next;
    });
  }, []);

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [activeModal, setActiveModal] = useState<ActiveStudioModal>(null);
  const [inspectedArtifact, setInspectedArtifact] = useState<StudioArtifact | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving' | 'unsaved'>('saved');

  // Canvas interaction state + Undo/Redo stacks
  const [toolMode, setToolMode] = useState<CanvasToolMode>('select');
  const [zoom, setZoom] = useState(() => studioSettings.defaultZoom || 0.72);
  const [pan, setPan] = useState({ x: 24, y: 24 });
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [undoStack, setUndoStack] = useState<StudioCanvasNode[][]>([]);
  const [redoStack, setRedoStack] = useState<StudioCanvasNode[][]>([]);
  const [pendingAnnotations, setPendingAnnotations] = useState<AnnotationContextPayload[]>([]);

  // Assistant, Runs, Collaboration
  const [messages, setMessages] = useState<AssistantChatMessage[]>([]);
  const [runsHistory, setRunsHistory] = useState<AgentRunRecord[]>([]);
  const [activeRun, setActiveRun] = useState<AgentRunRecord | null>(null);
  const [comments, setComments] = useState<CollaborationComment[]>([]);
  const [peers, setPeers] = useState<Array<{ id: string; userName: string; color: string; role: string; cursor?: { x: number; y: number } }>>([]);
  const [agentCursor, setAgentCursor] = useState<{ x: number; y: number; label: string } | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [syncingNodeIds, setSyncingNodeIds] = useState<string[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const pendingWsQueueRef = useRef<string[]>([]);
  const lastRevisionRef = useRef<number>(0);
  const cursorLastSentRef = useRef<number>(0);
  const saveTimerRef = useRef<number | null>(null);
  const unsubSseRef = useRef<(() => void) | null>(null);
  const chatAbortRef = useRef<AbortController | null>(null);

  const sendWsReliable = useCallback((payload: Record<string, unknown>) => {
    const serialized = JSON.stringify({
      ...payload,
      opId: payload.opId || `op-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    });
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(serialized);
    } else {
      pendingWsQueueRef.current = [...pendingWsQueueRef.current.slice(-99), serialized];
    }
  }, []);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) || projects[0] || FALLBACK_STARTER_PROJECT,
    [projects, activeProjectId]
  );

  // Initial load from Studio backend + Local Bridge probe
  const bootstrapWorkspace = useCallback(async () => {
    const bridge = await probeLocalBridge().catch(() => null);
    setBridgeStatus(bridge);
    const bridgeAppsIds = bridge?.apps?.filter((a) => a.installed).map((a) => a.id) || [];

    try {
      const [projRes, kitRes, wfRes, provRes, adapRes, mcpRes, auditRes] = await Promise.all([
        studioApi.listProjects(),
        studioApi.listBrandKits(),
        studioApi.listWorkflows(),
        studioApi.discoverProviders({
          bridgeConnected: Boolean(bridge?.authorized),
          bridgeApps: bridgeAppsIds,
          hasOpenAiKey: Boolean(sessionProviderKeys.openaiApiKey.trim()),
          hasAnthropicKey: Boolean(sessionProviderKeys.anthropicApiKey.trim()),
        }),
        studioApi.listAdapters(bridge?.apps || []),
        studioApi.listMcpServers(),
        studioApi.listAuditLogs(),
      ]);

      let nextProjects = projRes.projects;
      const shareSlug =
        typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('share')?.trim() : null;
      let sharedId: string | null = null;
      if (shareSlug) {
        try {
          const sharedRes = await studioApi.getSharedProject(shareSlug);
          if (sharedRes?.project) {
            sharedId = sharedRes.project.id;
            nextProjects = [
              sharedRes.project,
              ...nextProjects.filter((p) => p.id !== sharedRes.project.id),
            ];
          }
        } catch (shareErr) {
          console.warn('[JottingLabs Studio] Shared link lookup failed:', shareErr);
        }
      }

      if (nextProjects.length > 0) {
        // Rehydrate any locally saved user projects that were lost on an ephemeral server restart
        try {
          const cachedRaw = typeof window !== 'undefined' ? window.localStorage.getItem('jl_studio_projects_v1') : null;
          if (cachedRaw) {
            const cachedProjects = JSON.parse(cachedRaw) as StudioProject[];
            const serverIds = new Set(nextProjects.map((p) => p.id));
            const missingLocal = cachedProjects.filter(
              (cp) => cp?.id && cp.id !== 'proj-local-fallback' && !serverIds.has(cp.id) && cp.nodes?.length > 0
            );
            for (const localProj of missingLocal.slice(0, 4)) {
              const restored = await studioApi
                .createProject({
                  title: localProj.title,
                  workspaceName: localProj.workspaceName,
                  nodes: localProj.nodes,
                  edges: localProj.edges,
                  artifacts: localProj.artifacts,
                  connectedApps: localProj.connectedApps,
                })
                .catch(() => null);
              if (restored?.project) {
                nextProjects = [restored.project, ...nextProjects];
              }
            }
          }
        } catch {}

        setProjects(nextProjects);
        setActiveProjectId((prev) =>
          sharedId || (nextProjects.some((p) => p.id === prev) ? prev : nextProjects[0].id)
        );
      }
      setBrandKits(kitRes.brandKits);
      setWorkflows(wfRes.workflows);
      setProviders(provRes.providers);
      setAdapters(adapRes.adapters);
      setMcpServers(mcpRes.servers);
      setAuditLogs(auditRes.logs);

      const firstAvail = provRes.providers.find((p) => p.available);
      if (firstAvail) {
        setSelectedProviderId(firstAvail.id);
        setSelectedModel(firstAvail.defaultModel);
      }
    } catch (err) {
      console.warn('[JottingLabs Studio] Backend bootstrap warning:', err);
    } finally {
      setBootstrapDone(true);
    }
  }, [sessionProviderKeys.anthropicApiKey, sessionProviderKeys.openaiApiKey]);

  useEffect(() => {
    void bootstrapWorkspace();
  }, [bootstrapWorkspace]);

  // Resilient localStorage mirror so boards survive ephemeral server restarts
  useEffect(() => {
    if (!bootstrapDone) return;
    try {
      const compact = projects.slice(0, 12).map((p) => ({
        ...p,
        nodes: p.nodes.map((n) => ({
          ...n,
          mediaUrl: n.mediaUrl && n.mediaUrl.length > 180000 ? undefined : n.mediaUrl,
        })),
      }));
      window.localStorage.setItem('jl_studio_projects_v1', JSON.stringify(compact));
    } catch {}
  }, [bootstrapDone, projects]);

  // Auto-probe Local Bridge while Apps or Settings modal is open until authorized
  useEffect(() => {
    if ((activeModal !== 'apps' && activeModal !== 'settings') || bridgeStatus?.authorized) return;
    const timer = window.setInterval(async () => {
      const probed = await probeLocalBridge().catch(() => null);
      if (!probed) return;
      if (probed.authorized) {
        await bootstrapWorkspace();
      } else if (
        probed.running !== bridgeStatus?.running ||
        probed.paired !== bridgeStatus?.paired
      ) {
        setBridgeStatus(probed);
      }
    }, 3500);
    return () => window.clearInterval(timer);
  }, [activeModal, bridgeStatus?.authorized, bridgeStatus?.paired, bridgeStatus?.running, bootstrapWorkspace]);

  // Signal onReady only once initial workspace data and first layout frames are committed
  useEffect(() => {
    if (hasSignaledReadyRef.current) return;
    if (!bootstrapDone) {
      const safetyTimer = window.setTimeout(() => {
        if (!hasSignaledReadyRef.current) {
          hasSignaledReadyRef.current = true;
          onReadyRef.current?.();
        }
      }, 4200);
      return () => window.clearTimeout(safetyTimer);
    }

    let raf1 = 0;
    let raf2 = 0;
    raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        if (!hasSignaledReadyRef.current) {
          hasSignaledReadyRef.current = true;
          onReadyRef.current?.();
        }
      });
    });

    return () => {
      window.cancelAnimationFrame(raf1);
      window.cancelAnimationFrame(raf2);
    };
  }, [bootstrapDone]);

  // Reload project-scoped memories, runs, comments, and resilient WebSocket room when activeProjectId switches
  useEffect(() => {
    if (!activeProject?.id) return;
    const wsRoomId = activeProject.id === 'proj-local-fallback' ? 'proj-launch-film' : activeProject.id;
    let alive = true;
    lastRevisionRef.current = 0;
    let reconnectTimer: number | null = null;
    let reconnectAttempt = 0;

    if (activeProject.id !== 'proj-local-fallback') {
      void (async () => {
        try {
          const [memRes, runRes, cmtRes] = await Promise.all([
            studioApi.listMemories(activeProject.id),
            studioApi.listRuns(activeProject.id),
            studioApi.listComments(activeProject.id),
          ]);
          if (!alive) return;
          setMemories(memRes.memories);
          setRunsHistory(runRes.runs);
          setComments(cmtRes.comments);
        } catch {}
      })();
    }

    const connectWs = async () => {
      if (!alive) return;
      try {
        await ensureSupabaseInitialized();
        const { data: sessionData } = await supabase.auth.getSession();
        const accessToken = sessionData?.session?.access_token || '';
        if (!accessToken || !alive) {
          setWsConnected(false);
          return;
        }
        const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const hosted = window.location.protocol === 'jottings:' ? await window.jottingDesktop?.getHostedApiOrigin?.() : null;
        if (!alive || (window.location.protocol === 'jottings:' && !hosted)) { setWsConnected(false); return; }
        const wsOrigin = hosted ? hosted.replace(/^https:/, 'wss:') : `${proto}//${window.location.host}`;
        const userEmail = sessionData?.session?.user?.email || '';
        const userName =
          sessionData?.session?.user?.user_metadata?.full_name ||
          (userEmail ? userEmail.split('@')[0] : 'Developer');
        const ws = new WebSocket(
          `${wsOrigin}/ws/studio?projectId=${encodeURIComponent(wsRoomId)}&name=${encodeURIComponent(String(userName))}&role=owner&token=${encodeURIComponent(accessToken)}`
        );

        ws.onopen = () => {
          if (!alive) return;
          setWsConnected(true);
          reconnectAttempt = 0;
          if (lastRevisionRef.current > 0) {
            ws.send(JSON.stringify({ type: 'sync:request', lastRevision: lastRevisionRef.current }));
          }
          const queued = pendingWsQueueRef.current.splice(0, pendingWsQueueRef.current.length);
          for (const frame of queued) {
            if (ws.readyState === WebSocket.OPEN) ws.send(frame);
          }
        };

        ws.onmessage = (ev) => {
          try {
            const msg = JSON.parse(ev.data);
            if (typeof msg.revision === 'number') {
              lastRevisionRef.current = Math.max(lastRevisionRef.current, msg.revision);
            }
            if (msg.type === 'welcome' && typeof msg.revision === 'number') {
              lastRevisionRef.current = msg.revision;
            } else if (msg.type === 'presence' && Array.isArray(msg.peers)) {
              setPeers(msg.peers);
            } else if (msg.type === 'sync:state' && Array.isArray(msg.nodes)) {
              const appStates = (msg.appStates || {}) as Record<string, any>;
              setProjects((prev) =>
                prev.map((p) =>
                  p.id === activeProject.id
                    ? {
                        ...p,
                        nodes: (msg.nodes as StudioCanvasNode[]).map((n) =>
                          appStates[n.id] && !n.liveAppConnection
                            ? { ...n, liveAppConnection: appStates[n.id] }
                            : n
                        ),
                        edges: Array.isArray(msg.edges) ? msg.edges : p.edges,
                      }
                    : p
                )
              );
            } else if (msg.type === 'node:upsert' && Array.isArray(msg.nodes)) {
              setProjects((prev) =>
                prev.map((p) => {
                  if (p.id !== activeProject.id) return p;
                  const next = [...p.nodes];
                  for (const incoming of msg.nodes as StudioCanvasNode[]) {
                    if (!incoming?.id) continue;
                    const idx = next.findIndex((n) => n.id === incoming.id);
                    if (idx >= 0) next[idx] = { ...next[idx], ...incoming };
                    else next.push(incoming);
                  }
                  return { ...p, nodes: next };
                })
              );
            } else if ((msg.type === 'app:synced' || msg.type === 'app:sync') && msg.nodeId && msg.connection) {
              setProjects((prev) =>
                prev.map((p) =>
                  p.id === activeProject.id
                    ? {
                        ...p,
                        nodes: p.nodes.map((n) =>
                          n.id === msg.nodeId ? { ...n, liveAppConnection: msg.connection } : n
                        ),
                      }
                    : p
                )
              );
            } else if (msg.type === 'node:delete' && Array.isArray(msg.nodeIds)) {
              const delSet = new Set((msg.nodeIds as unknown[]).map(String));
              setProjects((prev) =>
                prev.map((p) =>
                  p.id === activeProject.id ? { ...p, nodes: p.nodes.filter((n) => !delSet.has(n.id)) } : p
                )
              );
            } else if (msg.type === 'canvas-patch' && msg.patch?.nodes) {
              setProjects((prev) =>
                prev.map((p) => (p.id === activeProject.id ? { ...p, nodes: msg.patch.nodes } : p))
              );
            } else if (msg.type === 'comment-added' && msg.comment?.id) {
              setComments((prev) =>
                prev.some((c) => c.id === msg.comment.id) ? prev : [...prev, msg.comment]
              );
            } else if (msg.type === 'agent:event' && msg.event) {
              const agentEv = msg.event;
              if (agentEv.type === 'artifact:created' && agentEv.artifact) {
                setProjects((prev) =>
                  prev.map((p) => {
                    if (p.id !== activeProject.id) return p;
                    return p.artifacts.some((a) => a.id === agentEv.artifact.id)
                      ? p
                      : { ...p, artifacts: [...p.artifacts, agentEv.artifact] };
                  })
                );
              } else if (agentEv.type === 'run:completed' || agentEv.type === 'run:failed') {
                setRunsHistory((prev) => [agentEv.run, ...prev.filter((r) => r.id !== agentEv.run.id)]);
              }
            }
          } catch {}
        };

        ws.onclose = () => {
          if (!alive) return;
          setWsConnected(false);
          const delay = Math.min(8000, 500 * Math.pow(2, reconnectAttempt));
          reconnectAttempt += 1;
          reconnectTimer = window.setTimeout(() => void connectWs(), delay);
        };

        wsRef.current = ws;
      } catch {}
    };

    void connectWs();

    return () => {
      alive = false;
      setWsConnected(false);
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [activeProject.id]);

  // Cmd/Ctrl+F search shortcut
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setSearchOpen((s) => !s);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Auto-save debounced project mutations
  const scheduleProjectSave = useCallback(
    (projectId: string, patch: Partial<StudioProject>) => {
      setSaveStatus('unsaved');
      if (!studioSettings.autoSave) return;
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = window.setTimeout(async () => {
        setSaveStatus('saving');
        try {
          await studioApi.updateProject(projectId, patch);
          setSaveStatus('saved');
        } catch {
          setSaveStatus('unsaved');
        }
      }, 550);
    },
    [studioSettings.autoSave]
  );

  const handleChangeNodes = useCallback(
    (nextNodes: StudioCanvasNode[], recordHistory = false) => {
      const prevNodes = activeProject.nodes;
      if (recordHistory) {
        setUndoStack((prev) => [...prev.slice(-24), prevNodes]);
        setRedoStack([]);
      }
      setProjects((prev) =>
        prev.map((p) => (p.id === activeProject.id ? { ...p, nodes: nextNodes, updatedAt: new Date().toISOString() } : p))
      );
      if (recordHistory) {
        scheduleProjectSave(activeProject.id, { nodes: nextNodes });
        const prevMap = new Map(prevNodes.map((n) => [n.id, n]));
        const nextMap = new Map(nextNodes.map((n) => [n.id, n]));
        const upserts = nextNodes
          .filter((n) => {
            const old = prevMap.get(n.id);
            return !old || JSON.stringify(old) !== JSON.stringify(n);
          })
          .map((n) => ({ ...n, localFilePath: undefined }));
        const deletedIds = prevNodes.filter((n) => !nextMap.has(n.id)).map((n) => n.id);

        if (upserts.length > 0 && upserts.length < nextNodes.length) {
          sendWsReliable({ type: 'node:upsert', nodes: upserts });
        } else if (upserts.length > 0) {
          sendWsReliable({
            type: 'canvas-patch',
            patch: { nodes: nextNodes.map((n) => ({ ...n, localFilePath: undefined })) },
          });
        }
        if (deletedIds.length > 0) {
          sendWsReliable({ type: 'node:delete', nodeIds: deletedIds });
        }
      }
    },
    [activeProject.id, activeProject.nodes, scheduleProjectSave, sendWsReliable]
  );

  const handleChangeEdges = useCallback(
    (nextEdges: StudioWireEdge[]) => {
      setProjects((prev) =>
        prev.map((p) => (p.id === activeProject.id ? { ...p, edges: nextEdges, updatedAt: new Date().toISOString() } : p))
      );
      scheduleProjectSave(activeProject.id, { edges: nextEdges });
    },
    [activeProject.id, scheduleProjectSave]
  );

  const handleUndo = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setRedoStack((r) => [...r, activeProject.nodes]);
      setProjects((ps) => ps.map((p) => (p.id === activeProject.id ? { ...p, nodes: last } : p)));
      scheduleProjectSave(activeProject.id, { nodes: last });
      return prev.slice(0, -1);
    });
  }, [activeProject.id, activeProject.nodes, scheduleProjectSave]);

  const handleRedo = useCallback(() => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[prev.length - 1];
      setUndoStack((u) => [...u, activeProject.nodes]);
      setProjects((ps) => ps.map((p) => (p.id === activeProject.id ? { ...p, nodes: next } : p)));
      scheduleProjectSave(activeProject.id, { nodes: next });
      return prev.slice(0, -1);
    });
  }, [activeProject.id, activeProject.nodes, scheduleProjectSave]);

  const handleAddNode = useCallback(
    (kind: StudioCanvasNode['kind'], worldX?: number, worldY?: number) => {
      const now = new Date().toISOString();
      const idx = activeProject.nodes.length;
      const baseX = Math.round(worldX ?? 140 + (idx % 4) * 56);
      const baseY = Math.round(worldY ?? 110 + (idx % 4) * 44);

      const titleMap: Record<StudioCanvasNode['kind'], string> = {
        frame: `Frame ${idx + 1}`,
        model3d: '3D Scene Study',
        artboard: 'Editorial Artboard',
        svg: 'Vector Emblem.svg',
        code: 'shader_rig.py',
        sheet: 'Spec Matrix',
        generative_ui: 'Interactive Controls',
        note: 'Studio Note',
        document: 'Brief.md',
        image: 'Image Reference',
        video: 'Video Clip',
        audio: 'Audio Track',
        html: 'Interactive Frame.html',
        native_app: 'Native App Adapter',
        slides: 'Presentation Deck',
        portal: 'Connected Portal',
        custom_tool: 'Custom Tool Output',
      };

      const sizeMap: Partial<Record<StudioCanvasNode['kind'], { w: number; h: number }>> = {
        frame: { w: 540, h: 380 },
        model3d: { w: 380, h: 270 },
        artboard: { w: 360, h: 220 },
        svg: { w: 320, h: 220 },
        sheet: { w: 460, h: 200 },
        code: { w: 330, h: 230 },
        generative_ui: { w: 380, h: 215 },
      };
      const dims = sizeMap[kind] || { w: 320, h: 210 };

      const newNode: StudioCanvasNode = {
        id: `node-${Date.now()}`,
        projectId: activeProject.id,
        kind,
        title: titleMap[kind] || 'Untitled Node',
        x: baseX,
        y: baseY,
        width: dims.w,
        height: dims.h,
        zIndex: idx + 2,
        sourceApplication:
          kind === 'model3d' || kind === 'code'
            ? 'Blender'
            : kind === 'svg'
            ? 'Illustrator'
            : kind === 'artboard'
            ? 'Figma'
            : 'JottingLabs',
        mediaUrl: kind === 'svg' ? createMinimalVectorEmblemUrl() : undefined,
        thumbnailUrl: kind === 'svg' ? createMinimalVectorEmblemUrl() : undefined,
        artboard:
          kind === 'artboard'
            ? {
                eyebrow: 'NORTHLIGHT · DRAFT',
                headline: 'Minimal Editorial Layout',
                subcopy: 'Double-click to edit copy & gradient or connect an AI task.',
                cta: 'Explore →',
                gradient: 'linear-gradient(135deg, #141715 0%, #1E3328 60%, #2E6F4E 100%)',
                aspect: '16:9',
              }
            : undefined,
        content:
          kind === 'document'
            ? '# Specification\n\nDouble-click to edit markdown or ask the workspace agent to draft deliverables.'
            : kind === 'code'
            ? `import bpy\n\n# Procedural rim light preset\nlight = bpy.data.lights.new(name="RimKey", type='AREA')\nlight.energy = 240`
            : kind === 'model3d'
            ? JSON.stringify(
                {
                  sceneName: 'Studio_Study',
                  materials: [{ name: 'Matte_Moss', baseColor: '#2E6F4E', metallic: 0.8, roughness: 0.28 }],
                },
                null,
                2
              )
            : undefined,
        sheetData:
          kind === 'sheet'
            ? [
                ['Deliverable', 'Format', 'Ratio', 'Owner'],
                ['Hero Keyframe', '.png / .glb', '16:9', 'Blender'],
                ['System Tokens', '.svg / Figma', 'Modular', 'Design'],
                ['Final Edit', '.mp4 / .webm', '60fps', 'Video Lab'],
              ]
            : undefined,
        generativeUiSpec:
          kind === 'generative_ui'
            ? {
                id: `ui-slider-${Date.now()}`,
                kind: 'slider',
                title: 'Rim Exposure Trim',
                subtitle: 'Interactive studio parameter preview',
                payload: { label: 'Key Intensity', min: 0, max: 200, step: 5, value: 120, unit: 'lux' },
              }
            : undefined,
        noteText: kind === 'note' ? 'Capture creative direction, palette ratios, or frame review feedback.' : undefined,
        createdAt: now,
        updatedAt: now,
      };
      handleChangeNodes([...activeProject.nodes, newNode], true);
      setSelectedIds([newNode.id]);
    },
    [activeProject.id, activeProject.nodes, handleChangeNodes]
  );

  const handleLoadShowcase = useCallback(() => {
    const now = new Date().toISOString();
    const preset = createShowcaseBoardPreset(activeProject.id, now);
    setUndoStack((prev) => [...prev.slice(-24), activeProject.nodes]);
    setRedoStack([]);
    setProjects((prev) =>
      prev.map((p) =>
        p.id === activeProject.id
          ? {
              ...p,
              nodes: preset.nodes,
              edges: preset.edges,
              artifacts: preset.artifacts,
              updatedAt: now,
            }
          : p
      )
    );
    scheduleProjectSave(activeProject.id, {
      nodes: preset.nodes,
      edges: preset.edges,
      artifacts: preset.artifacts,
    });
    setSelectedIds([]);
    setZoom(0.68);
    setPan({ x: 36, y: 28 });
  }, [activeProject.id, activeProject.nodes, scheduleProjectSave]);

  const handleFitToScreen = useCallback(() => {
    if (!boardRef.current || activeProject.nodes.length === 0) {
      setZoom(0.9);
      setPan({ x: 40, y: 40 });
      return;
    }
    const xs = activeProject.nodes.map((n) => n.x);
    const ys = activeProject.nodes.map((n) => n.y);
    const x2s = activeProject.nodes.map((n) => n.x + n.width);
    const y2s = activeProject.nodes.map((n) => n.y + n.height);
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    const maxX = Math.max(...x2s);
    const maxY = Math.max(...y2s);
    const boxW = Math.max(200, maxX - minX + 120);
    const boxH = Math.max(200, maxY - minY + 120);
    const viewW = boardRef.current.clientWidth;
    const viewH = boardRef.current.clientHeight;
    const nextZoom = Math.max(0.25, Math.min(1.2, Math.min(viewW / boxW, viewH / boxH)));
    setZoom(nextZoom);
    setPan({
      x: (viewW - (maxX - minX) * nextZoom) / 2 - minX * nextZoom,
      y: (viewH - (maxY - minY) * nextZoom) / 2 - minY * nextZoom,
    });
  }, [activeProject.nodes]);

  const handleNewProject = useCallback(async () => {
    try {
      const res = await studioApi.createProject({
        title: `Project ${projects.length + 1}`,
        workspaceName: activeProject.workspaceName,
      });
      setProjects((prev) => [res.project, ...prev]);
      setActiveProjectId(res.project.id);
      setMessages([]);
      setSelectedIds([]);
    } catch (err) {
      console.error(err);
    }
  }, [activeProject.workspaceName, projects.length]);

  const subscribeToRun = useCallback(
    (run: AgentRunRecord) => {
      unsubSseRef.current?.();
      setActiveRun(run);
      const assistantMsgId = `msg-ast-${run.id}`;
      setMessages((prev) => [
        ...prev,
        {
          id: assistantMsgId,
          role: 'assistant',
          text: '',
          timestamp: new Date().toISOString(),
          runId: run.id,
          artifacts: [],
        },
      ]);

      const unsub = studioApi.subscribeRunEvents(run.id, (ev) => {
        if (ev.type === 'run:updated' || ev.type === 'run:paused') {
          setActiveRun(ev.run);
        } else if (ev.type === 'task:updated' || ev.type === 'approval:required') {
          setActiveRun((prev) =>
            prev
              ? {
                  ...prev,
                  tasks: prev.tasks.map((t) => (t.id === ev.task.id ? ev.task : t)),
                }
              : prev
          );
          const createdNodes = Array.isArray((ev.task.outputs as any)?.createdNodes)
            ? ((ev.task.outputs as any).createdNodes as StudioCanvasNode[])
            : [];
          if (createdNodes.length > 0) {
            setAgentCursor({ x: createdNodes[0].x + 20, y: createdNodes[0].y + 20, label: ev.task.title });
            setProjects((prev) =>
              prev.map((p) => {
                if (p.id !== activeProject.id) return p;
                const existingIds = new Set(p.nodes.map((n) => n.id));
                const fresh = createdNodes.filter((n) => !existingIds.has(n.id));
                return fresh.length > 0 ? { ...p, nodes: [...p.nodes, ...fresh] } : p;
              })
            );
          }
        } else if (ev.type === 'artifact:created') {
          setProjects((prev) =>
            prev.map((p) => {
              if (p.id !== activeProject.id) return p;
              const exists = p.artifacts.some((a) => a.id === ev.artifact.id);
              return exists ? p : { ...p, artifacts: [...p.artifacts, ev.artifact] };
            })
          );
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId
                ? { ...m, artifacts: [...(m.artifacts || []), ev.artifact] }
                : m
            )
          );
        } else if (ev.type === 'assistant:delta') {
          setMessages((prev) =>
            prev.map((m) => (m.id === assistantMsgId ? { ...m, text: m.text + ev.delta } : m))
          );
        } else if (ev.type === 'run:completed' || ev.type === 'run:failed' || ev.type === 'run:cancelled') {
          setActiveRun(null);
          setAgentCursor(null);
          setRunsHistory((prev) => [ev.run, ...prev.filter((r) => r.id !== ev.run.id)]);
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId
                ? {
                    ...m,
                    text: m.text || ev.run.summary || ev.run.error || `Run ${ev.run.status}.`,
                    error: ev.type === 'run:failed' ? ev.run.error : undefined,
                  }
                : m
            )
          );
          // Refresh project snapshot cleanly from disk store
          void studioApi.getProject(activeProject.id).then((res) => {
            setProjects((prev) => prev.map((p) => (p.id === res.project.id ? res.project : p)));
          }).catch(() => {});
        }
      });

      unsubSseRef.current = unsub;
    },
    [activeProject.id]
  );

  const resolveSessionApiKey = useCallback(
    (providerId: UniversalProviderKind): string | undefined => {
      if (providerId === 'openai-api') return sessionProviderKeys.openaiApiKey.trim() || undefined;
      if (providerId === 'anthropic-api') return sessionProviderKeys.anthropicApiKey.trim() || undefined;
      return undefined;
    },
    [sessionProviderKeys.anthropicApiKey, sessionProviderKeys.openaiApiKey]
  );

  const handleStageHarnessToCanvas = useCallback(
    async (msg: AssistantChatMessage) => {
      if (!msg.harnessSlots || activeProject.id === 'proj-local-fallback') return;
      const claudeSlot = msg.harnessSlots.find((s) => s.slot === 'claude');
      const gptSlot = msg.harnessSlots.find((s) => s.slot === 'chatgpt');
      const combinedMd = [
        `# AI Harness Synthesis (${msg.harnessMode === 'handoff' ? 'Claude → ChatGPT Handoff' : 'Parallel Compare'})`,
        msg.promptText ? `**Objective:** ${msg.promptText}` : '',
        claudeSlot?.text ? `\n## Claude (${claudeSlot.model})\n\n${claudeSlot.text}` : '',
        gptSlot?.text ? `\n## ChatGPT (${gptSlot.model})\n\n${gptSlot.text}` : '',
      ]
        .filter(Boolean)
        .join('\n');

      await studioApi.stageHarnessNodeViaMcp({
        projectId: activeProject.id,
        title: `Harness: ${(msg.promptText || 'Comparison').slice(0, 40)}`,
        content: combinedMd,
        sourceApplication: 'Claude + ChatGPT Harness',
      });
      const refreshed = await studioApi.getProject(activeProject.id);
      setProjects((prev) => prev.map((p) => (p.id === refreshed.project.id ? refreshed.project : p)));
    },
    [activeProject.id]
  );

  const handleSubmitPrompt = useCallback(
    async (
      prompt: string,
      mode: AssistantExecMode,
      attachments: Array<{ name: string; mimeType: string; base64Data: string; previewUrl?: string }>
    ) => {
      const userMsg: AssistantChatMessage = {
        id: `msg-usr-${Date.now()}`,
        role: 'user',
        text: prompt,
        timestamp: new Date().toISOString(),
        attachments: attachments.map((a) => ({ name: a.name, mimeType: a.mimeType, previewUrl: a.previewUrl })),
      };
      setMessages((prev) => [...prev, userMsg]);

      const annotationsStr =
        pendingAnnotations.length > 0 ? JSON.stringify(pendingAnnotations) : '';
      setPendingAnnotations([]);
      const bridgeCfg = getSavedBridgeConfig();
      const bridgeUrl = bridgeStatus?.authorized ? bridgeCfg.bridgeUrl : undefined;
      const bridgeToken = bridgeStatus?.authorized ? bridgeCfg.bridgeToken : undefined;

      if (mode === 'ensemble-parallel' || mode === 'ensemble-handoff') {
        chatAbortRef.current?.abort();
        const abortCtrl = new AbortController();
        chatAbortRef.current = abortCtrl;
        const harnessMode: 'parallel' | 'handoff' = mode === 'ensemble-parallel' ? 'parallel' : 'handoff';

        const claudeCliAvail = providers.find((p) => p.id === 'claude-code')?.available;
        const codexCliAvail = providers.find((p) => p.id === 'chatgpt-codex')?.available;

        const useAnthropicKey =
          Boolean(sessionProviderKeys.anthropicApiKey.trim()) &&
          (!claudeCliAvail || selectedProviderId === 'anthropic-api');
        const useOpenAiKey =
          Boolean(sessionProviderKeys.openaiApiKey.trim()) &&
          (!codexCliAvail || selectedProviderId === 'openai-api');

        const claudeCfg: { providerId: 'claude-code' | 'anthropic-api' | 'gemini'; model?: string; apiKey?: string } =
          useAnthropicKey
            ? {
                providerId: 'anthropic-api',
                model: selectedProviderId === 'anthropic-api' ? selectedModel : 'claude-sonnet-4-5',
                apiKey: sessionProviderKeys.anthropicApiKey.trim(),
              }
            : claudeCliAvail
            ? {
                providerId: 'claude-code',
                model: selectedProviderId === 'claude-code' ? selectedModel : 'claude-sonnet-4-5',
              }
            : {
                providerId: 'gemini',
                model: 'gemini-4-hydrogen',
              };

        const chatgptCfg: { providerId: 'chatgpt-codex' | 'openai-api' | 'gemini'; model?: string; apiKey?: string } =
          useOpenAiKey
            ? {
                providerId: 'openai-api',
                model: selectedProviderId === 'openai-api' ? selectedModel : 'gpt-4o',
                apiKey: sessionProviderKeys.openaiApiKey.trim(),
              }
            : codexCliAvail
            ? {
                providerId: 'chatgpt-codex',
                model: selectedProviderId === 'chatgpt-codex' ? selectedModel : 'gpt-5-codex',
              }
            : {
                providerId: 'gemini',
                model: 'gemini-4-neon',
              };

        const astId = `msg-harness-${Date.now()}`;
        setMessages((prev) => [
          ...prev,
          {
            id: astId,
            role: 'assistant',
            text: '',
            promptText: prompt,
            harnessMode,
            timestamp: new Date().toISOString(),
            harnessSlots: [
              {
                slot: 'claude',
                providerLabel:
                  claudeCfg.providerId === 'claude-code'
                    ? 'Claude Code CLI'
                    : claudeCfg.providerId === 'anthropic-api'
                    ? 'Claude API'
                    : 'Gemini Fallback (Architect)',
                model: claudeCfg.model || 'gemini-4-hydrogen',
                text: '',
                status: 'pending',
              },
              {
                slot: 'chatgpt',
                providerLabel:
                  chatgptCfg.providerId === 'chatgpt-codex'
                    ? 'ChatGPT Codex CLI'
                    : chatgptCfg.providerId === 'openai-api'
                    ? 'ChatGPT API'
                    : 'Gemini Fallback (Implementer)',
                model: chatgptCfg.model || 'gemini-4-neon',
                text: '',
                status: 'pending',
              },
            ],
          },
        ]);

        const selectedSummary = activeProject.nodes
          .filter((n) => selectedIds.includes(n.id))
          .map((n) => `${n.title} (${n.kind})`)
          .join(', ');

        const updateSlot = (
          slotName: 'claude' | 'chatgpt',
          updater: (prevSlot: NonNullable<AssistantChatMessage['harnessSlots']>[number]) => NonNullable<AssistantChatMessage['harnessSlots']>[number]
        ) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === astId && m.harnessSlots
                ? {
                    ...m,
                    harnessSlots: m.harnessSlots.map((s) => (s.slot === slotName ? updater(s) : s)),
                  }
                : m
            )
          );
        };

        await studioApi.streamEnsembleHarness(
          {
            mode: harnessMode,
            objective: prompt,
            projectId: activeProject.id !== 'proj-local-fallback' ? activeProject.id : undefined,
            systemInstruction: `Selected canvas items: ${selectedSummary || 'none'}. Annotations: ${annotationsStr || 'none'}.`,
            claude: claudeCfg,
            chatgpt: chatgptCfg,
            bridgeUrl,
            bridgeToken,
          },
          {
            signal: abortCtrl.signal,
            onMemberStart: ({ slot, model }) =>
              updateSlot(slot, (s) => ({ ...s, model, status: 'streaming' })),
            onMemberDelta: ({ slot, delta }) =>
              updateSlot(slot, (s) => ({ ...s, status: 'streaming', text: s.text + delta })),
            onMemberDone: ({ slot, model, text }) =>
              updateSlot(slot, (s) => ({ ...s, model, status: 'done', text: text || s.text })),
            onMemberError: ({ slot, error }) =>
              updateSlot(slot, (s) => ({ ...s, status: 'error', error })),
            onHandoffStage: ({ summary }) =>
              setMessages((prev) => prev.map((m) => (m.id === astId ? { ...m, handoffNote: summary } : m))),
            onError: (errMsg) =>
              setMessages((prev) => prev.map((m) => (m.id === astId ? { ...m, error: errMsg } : m))),
          }
        );
        return;
      }

      if (mode === 'chat') {
        chatAbortRef.current?.abort();
        const abortCtrl = new AbortController();
        chatAbortRef.current = abortCtrl;
        const astId = `msg-chat-${Date.now()}`;
        setMessages((prev) => [...prev, { id: astId, role: 'assistant', text: '', timestamp: new Date().toISOString() }]);

        const selectedSummary = activeProject.nodes
          .filter((n) => selectedIds.includes(n.id))
          .map((n) => `${n.title} (${n.kind})`)
          .join(', ');

        await studioApi.streamDirectChat(
          {
            providerId: selectedProviderId,
            model: selectedModel,
            systemInstruction: `You are JottingLabs Creative Workspace Assistant. Selected canvas items: ${selectedSummary || 'none'}. Annotations: ${annotationsStr || 'none'}.`,
            messages: [
              ...messages.slice(-8).map((m) => ({ role: m.role, text: m.text })),
              { role: 'user', text: prompt },
            ],
            apiKey: resolveSessionApiKey(selectedProviderId),
            bridgeUrl,
            bridgeToken,
            attachments: attachments.map((a) => ({ mimeType: a.mimeType, base64Data: a.base64Data, name: a.name })),
          },
          {
            signal: abortCtrl.signal,
            onDelta: (delta) =>
              setMessages((prev) => prev.map((m) => (m.id === astId ? { ...m, text: m.text + delta } : m))),
            onDone: () => {},
            onError: (errMsg) =>
              setMessages((prev) => prev.map((m) => (m.id === astId ? { ...m, error: errMsg } : m))),
          }
        );
        return;
      }

      try {
        const res = await studioApi.startRun({
          projectId: activeProject.id,
          objective: prompt,
          providerId: selectedProviderId,
          model: selectedModel,
          nodes: activeProject.nodes,
          selectedNodeIds: selectedIds,
          annotationsContext: annotationsStr,
          connectedApps: activeProject.connectedApps,
          bridgeUrl,
          bridgeToken,
          apiKey: resolveSessionApiKey(selectedProviderId),
        });
        subscribeToRun(res.run);
      } catch (err: any) {
        setMessages((prev) => [
          ...prev,
          {
            id: `msg-err-${Date.now()}`,
            role: 'assistant',
            text: '',
            error: err?.message || 'Failed to launch agent run.',
            timestamp: new Date().toISOString(),
          },
        ]);
      }
    },
    [
      activeProject.connectedApps,
      activeProject.id,
      activeProject.nodes,
      bridgeStatus?.authorized,
      messages,
      pendingAnnotations,
      providers,
      resolveSessionApiKey,
      selectedIds,
      selectedModel,
      selectedProviderId,
      sessionProviderKeys.anthropicApiKey,
      sessionProviderKeys.openaiApiKey,
      subscribeToRun,
    ]
  );

  const handleCaptureCanvasScreenshot = useCallback(async () => {
    if (!boardRef.current) return null;
    try {
      const canvas = await html2canvas(boardRef.current, { useCORS: true, logging: false, scale: 1 });
      const dataUrl = canvas.toDataURL('image/png');
      return {
        name: `canvas_capture_${Date.now()}.png`,
        mimeType: 'image/png',
        base64Data: dataUrl.split(',')[1] || '',
        previewUrl: dataUrl,
      };
    } catch {
      return null;
    }
  }, []);

  const handleExportBoard = useCallback(() => {
    const blob = new Blob([JSON.stringify(activeProject, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeProject.title.replace(/[^a-zA-Z0-9_-]/g, '_')}.jottinglabs.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, [activeProject]);

  const handleImportBoard = useCallback(async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Partial<StudioProject>;
      if (!parsed || !Array.isArray(parsed.nodes)) return;
      const res = await studioApi.createProject({
        title: parsed.title ? `${parsed.title} (Imported)` : file.name.replace(/\.json$/i, ''),
        workspaceName: parsed.workspaceName || activeProject.workspaceName,
        nodes: parsed.nodes,
        edges: Array.isArray(parsed.edges) ? parsed.edges : [],
        artifacts: Array.isArray(parsed.artifacts) ? parsed.artifacts : [],
        connectedApps: Array.isArray(parsed.connectedApps) ? parsed.connectedApps : activeProject.connectedApps,
      });
      setProjects((prev) => [res.project, ...prev]);
      setActiveProjectId(res.project.id);
      setSelectedIds([]);
      setMessages([]);
    } catch (err) {
      console.warn('[JottingLabs Studio] Import workspace failed:', err);
    }
  }, [activeProject.connectedApps, activeProject.workspaceName]);

  const handleStageMediaNode = useCallback(
    ({ kind, title, mediaUrl }: { kind: 'image' | 'video'; title: string; mediaUrl: string }) => {
      const now = new Date().toISOString();
      const idx = activeProject.nodes.length;
      const newNode: StudioCanvasNode = {
        id: `node-media-${Date.now()}`,
        projectId: activeProject.id,
        kind,
        title,
        x: 180 + (idx % 4) * 52,
        y: 150 + (idx % 4) * 44,
        width: 360,
        height: 240,
        zIndex: idx + 3,
        sourceApplication: 'Browser Media Lab',
        mimeType: kind === 'image' ? 'image/png' : 'video/webm',
        mediaUrl,
        createdAt: now,
        updatedAt: now,
      };
      handleChangeNodes([...activeProject.nodes, newNode], true);
      setSelectedIds([newNode.id]);
    },
    [activeProject.id, activeProject.nodes, handleChangeNodes]
  );

  const handleSyncNodeToApp = useCallback(
    async (node: StudioCanvasNode, action: 'connect' | 'sync' | 'execute' | 'push' = 'sync') => {
      setSyncingNodeIds((prev) => (prev.includes(node.id) ? prev : [...prev, node.id]));
      try {
        const res = await studioApi.syncFileWithApp({
          projectId: activeProject.id,
          nodeId: node.id,
          targetApp: node.sourceApplication,
          action,
          content: node.content,
          title: node.title,
          bridgeConnected: Boolean(bridgeStatus?.authorized),
          node: { ...node, localFilePath: undefined },
        });
        if (Array.isArray(res.updatedNodes) && res.updatedNodes.length > 0) {
          setProjects((prev) =>
            prev.map((p) => {
              if (p.id !== activeProject.id) return p;
              const nextNodes = [...p.nodes];
              for (const u of res.updatedNodes) {
                const idx = nextNodes.findIndex((x) => x.id === u.id);
                if (idx >= 0) nextNodes[idx] = { ...nextNodes[idx], ...u };
                else nextNodes.push(u);
              }
              return { ...p, nodes: nextNodes, updatedAt: new Date().toISOString() };
            })
          );
          sendWsReliable({ type: 'node:upsert', nodes: res.updatedNodes });
        }
        sendWsReliable({
          type: 'app:sync',
          nodeId: node.id,
          connection: res.connection,
          executionOutput: res.executionOutput,
        });
      } catch (err) {
        console.warn('[JottingLabs Studio] Live app sync warning:', err);
      } finally {
        setSyncingNodeIds((prev) => prev.filter((id) => id !== node.id));
      }
    },
    [activeProject.id, bridgeStatus?.authorized, sendWsReliable]
  );

  const handleSyncAllFilesToApps = useCallback(async () => {
    const fileNodes = activeProject.nodes.filter((n) => n.kind !== 'frame');
    const ids = fileNodes.map((n) => n.id);
    setSyncingNodeIds(ids);
    try {
      const res = await studioApi.syncAllProjectFiles({
        projectId: activeProject.id,
        bridgeConnected: Boolean(bridgeStatus?.authorized),
      });
      if (Array.isArray(res.updatedNodes) && res.updatedNodes.length > 0) {
        setProjects((prev) =>
          prev.map((p) => {
            if (p.id !== activeProject.id) return p;
            const map = new Map(res.updatedNodes.map((u) => [u.id, u]));
            return {
              ...p,
              nodes: p.nodes.map((n) => (map.has(n.id) ? { ...n, ...map.get(n.id)! } : n)),
              updatedAt: new Date().toISOString(),
            };
          })
        );
        sendWsReliable({ type: 'node:upsert', nodes: res.updatedNodes });
      }
    } catch (err) {
      console.warn('[JottingLabs Studio] Sync all files failed:', err);
    } finally {
      setSyncingNodeIds([]);
    }
  }, [activeProject.id, activeProject.nodes, bridgeStatus?.authorized, sendWsReliable]);

  const handleToggleFullscreen = () => {
    if (!document.fullscreenElement) {
      rootRef.current?.requestFullscreen?.().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen?.().catch(() => {});
      setIsFullscreen(false);
    }
  };

  return (
    <div
      ref={rootRef}
      data-morph-stage={isMorphDissolving ? 'source' : isMorphStaged || morphRevealActive ? 'destination' : undefined}
      className={`flex h-screen w-screen overflow-hidden ${
        isMorphDissolving
          ? 'morph-stage-dissolve'
          : isMorphStaged
          ? 'morph-stage-hidden'
          : morphRevealActive
          ? 'morph-stage-reveal'
          : ''
      } ${darkMode ? 'bg-[#0B0D0C] text-neutral-100' : 'bg-[#F7F7F5] text-[#141715]'}`}
    >
      {/* Left Navigation & Workspace Sidebar */}
      <StudioLeftSidebar
        collapsed={leftCollapsed}
        onToggleCollapse={() => setLeftCollapsed((c) => !c)}
        width={leftWidth}
        onResizeWidth={setLeftWidth}
        projects={projects}
        activeProjectId={activeProject.id}
        onSelectProject={(id) => {
          setActiveProjectId(id);
          setSelectedIds([]);
        }}
        onNewProject={handleNewProject}
        onOpenModal={(sec: LeftSidebarSection) => {
          if (sec === 'assistant') setAssistantCollapsed(false);
          else setActiveModal(sec);
        }}
        onToggleAssistant={() => setAssistantCollapsed((c) => !c)}
        connectedAppsCount={bridgeStatus?.authorized ? bridgeStatus.apps.filter((a) => a.installed).length : activeProject.connectedApps.length}
        runningAgentsCount={activeRun ? 1 : 0}
        providers={providers}
        darkMode={darkMode}
        workspaceName={activeProject.workspaceName}
      />

      {/* Center Column: Top Toolbar + Infinite Canvas */}
      <div className="flex flex-1 min-w-0 flex-col h-full">
        <StudioTopBar
          projectTitle={activeProject.title}
          onRenameProject={(title) => {
            setProjects((prev) => prev.map((p) => (p.id === activeProject.id ? { ...p, title } : p)));
            scheduleProjectSave(activeProject.id, { title });
          }}
          saveStatus={saveStatus}
          toolMode={toolMode}
          onChangeToolMode={setToolMode}
          zoom={zoom}
          onZoomIn={() => setZoom((z) => Math.min(2.6, z * 1.15))}
          onZoomOut={() => setZoom((z) => Math.max(0.2, z * 0.85))}
          onFitToScreen={handleFitToScreen}
          onOpenSearch={() => setSearchOpen((s) => !s)}
          onOpenShare={() => setActiveModal('share')}
          onExportBoard={handleExportBoard}
          onImportBoard={handleImportBoard}
          onOpenBridgeModal={() => setActiveModal('apps')}
          onBackToEditor={onBackToEditor}
          isFullscreen={isFullscreen}
          onToggleFullscreen={handleToggleFullscreen}
          darkMode={darkMode}
          onToggleDarkMode={(e) => toggleTheme(e)}
          activeAgentRunning={Boolean(activeRun)}
          bridgeStatus={bridgeStatus}
          peers={peers}
        />

        <InfiniteCanvasBoard
          boardRef={boardRef}
          nodes={activeProject.nodes}
          edges={activeProject.edges}
          selectedIds={selectedIds}
          onSelectIds={setSelectedIds}
          onChangeNodes={handleChangeNodes}
          onChangeEdges={handleChangeEdges}
          onAddNode={handleAddNode}
          onLoadShowcase={handleLoadShowcase}
          onInspectNode={(node) => {
            const art = activeProject.artifacts.find((a) => a.id === node.artifactId) || {
              id: node.id,
              projectId: activeProject.id,
              title: node.title,
              kind: node.kind === 'model3d' ? ('model3d' as const) : ('document' as const),
              sourceApplication: node.sourceApplication || 'JottingLabs',
              fileLocation: node.localFilePath,
              url: node.mediaUrl,
              mimeType: node.mimeType || 'text/plain',
              version: 1,
              editableNativeFormat: Boolean(node.editableNative),
              content: node.content || node.noteText,
              versions: [
                {
                  version: 1,
                  createdAt: node.updatedAt,
                  createdBy: 'Workspace',
                  summary: 'Current canvas snapshot',
                  content: node.content,
                  url: node.mediaUrl,
                },
              ],
              createdAt: node.createdAt,
              updatedAt: node.updatedAt,
            };
            setInspectedArtifact(art);
            setActiveModal('artifact');
          }}
          onSendAnnotationToAssistant={(payload) => {
            setPendingAnnotations((prev) => [...prev, payload]);
            setAssistantCollapsed(false);
          }}
          onUndo={handleUndo}
          onRedo={handleRedo}
          toolMode={toolMode}
          onChangeToolMode={setToolMode}
          zoom={zoom}
          pan={pan}
          onChangeZoom={setZoom}
          onChangePan={setPan}
          onFitToScreen={handleFitToScreen}
          searchOpen={searchOpen}
          onCloseSearch={() => setSearchOpen(false)}
          darkMode={darkMode}
          studioSettings={studioSettings}
          morphRevealActive={morphRevealActive}
          peers={peers}
          agentCursor={agentCursor}
          onCursorMove={(x, y) => {
            const now = Date.now();
            if (now - cursorLastSentRef.current < 60) return;
            cursorLastSentRef.current = now;
            if (wsRef.current?.readyState === WebSocket.OPEN) {
              wsRef.current.send(JSON.stringify({ type: 'cursor', x, y, selectedNodeIds: selectedIds }));
            }
          }}
          wsConnected={wsConnected}
          syncingNodeIds={syncingNodeIds}
          onSyncNodeToApp={handleSyncNodeToApp}
          onOpenAppsModal={() => setActiveModal('apps')}
        />
      </div>

      {/* Right Resizable & Collapsible AI Assistant */}
      <StudioAssistantPanel
        collapsed={assistantCollapsed}
        onToggleCollapse={() => setAssistantCollapsed((c) => !c)}
        width={assistantWidth}
        onResizeWidth={setAssistantWidth}
        projectTitle={activeProject.title}
        messages={messages}
        activeRun={activeRun}
        runsHistory={runsHistory}
        providers={providers}
        selectedProviderId={selectedProviderId}
        selectedModel={selectedModel}
        onSelectProvider={(id, mdl) => {
          setSelectedProviderId(id);
          setSelectedModel(mdl);
        }}
        selectedNodes={activeProject.nodes.filter((n) => selectedIds.includes(n.id))}
        pendingAnnotations={pendingAnnotations}
        onClearAnnotation={(id) => setPendingAnnotations((prev) => prev.filter((a) => a.annotationId !== id))}
        connectedApps={activeProject.connectedApps}
        onToggleConnectedApp={(appId) => {
          const next = activeProject.connectedApps.includes(appId)
            ? activeProject.connectedApps.filter((a) => a !== appId)
            : [...activeProject.connectedApps, appId];
          setProjects((prev) => prev.map((p) => (p.id === activeProject.id ? { ...p, connectedApps: next } : p)));
          scheduleProjectSave(activeProject.id, { connectedApps: next });
        }}
        availableAppIds={adapters.map((a) => a.id)}
        activeBrandKit={brandKits.find((b) => b.id === activeProject.brandKitId) || brandKits[0] || null}
        onSubmitPrompt={handleSubmitPrompt}
        onStageHarnessToCanvas={handleStageHarnessToCanvas}
        onCaptureCanvasScreenshot={handleCaptureCanvasScreenshot}
        onControlRun={async (runId, action) => {
          const res = await studioApi.controlRun(runId, action);
          setActiveRun(action === 'cancel' ? null : res.run);
        }}
        onApproveTask={async (runId, taskId, approved) => {
          await studioApi.approveTask(runId, taskId, approved);
        }}
        onInspectArtifact={(art) => {
          setInspectedArtifact(art);
          setActiveModal('artifact');
        }}
        onRetryRun={(objective) => void handleSubmitPrompt(objective, 'agent', [])}
        onOpenAccountsModal={() => setActiveModal('accounts')}
        darkMode={darkMode}
      />

      {/* Drawers & Inspector Modals */}
      <StudioModals
        modal={activeModal}
        onClose={() => setActiveModal(null)}
        darkMode={darkMode}
        onToggleTheme={toggleTheme}
        onBackToEditor={onBackToEditor}
        studioSettings={studioSettings}
        onUpdateStudioSettings={handleUpdateStudioSettings}
        project={activeProject}
        bridgeStatus={bridgeStatus}
        onRefreshBridge={() => void bootstrapWorkspace()}
        onInitiatePairing={() => initiateBridgePairing()}
        onConfirmPairing={async (code) => {
          const res = await confirmBridgePairing(code);
          if (res.ok) await bootstrapWorkspace();
          return res;
        }}
        onToggleBridgePerm={async (cap: PermissionCapability, val: boolean) => {
          const res = await updateBridgePermissions({ [cap]: val });
          if (res.ok && res.permissions) {
            setBridgeStatus((prev) => (prev ? { ...prev, permissions: res.permissions! } : prev));
          }
        }}
        adapters={adapters}
        mcpServers={mcpServers}
        onRegisterMcp={async (payload) => {
          const cfg = getSavedBridgeConfig();
          const res = await studioApi.registerMcpServer({
            ...payload,
            bridgeUrl: bridgeStatus?.authorized ? cfg.bridgeUrl : undefined,
            bridgeToken: bridgeStatus?.authorized ? cfg.bridgeToken : undefined,
          });
          setMcpServers((prev) => [...prev, res.server]);
        }}
        onDeleteMcp={async (id) => {
          await studioApi.deleteMcpServer(id);
          setMcpServers((prev) => prev.filter((s) => s.id !== id));
        }}
        auditLogs={auditLogs}
        brandKits={brandKits}
        brandReport={brandReport}
        onSaveBrandKit={async (kit) => {
          const res = await studioApi.saveBrandKit(kit);
          setBrandKits((prev) => {
            const exists = prev.some((b) => b.id === res.brandKit.id);
            return exists ? prev.map((b) => (b.id === res.brandKit.id ? res.brandKit : b)) : [...prev, res.brandKit];
          });
        }}
        onValidateBrandKit={async (kitId, overridden) => {
          const res = await studioApi.validateBrandKit(kitId, activeProject.id, overridden);
          setBrandReport(res.report);
        }}
        memories={memories}
        onSaveMemory={async (mem) => {
          const res = await studioApi.saveMemory(mem);
          setMemories((prev) => [res.memory, ...prev.filter((m) => m.id !== res.memory.id)]);
        }}
        onDeleteMemory={async (id) => {
          await studioApi.deleteMemory(id);
          setMemories((prev) => prev.filter((m) => m.id !== id));
        }}
        workflows={workflows}
        onRunWorkflow={async (wfId, inputs) => {
          const cfg = getSavedBridgeConfig();
          const res = await studioApi.runWorkflow(wfId, {
            projectId: activeProject.id,
            inputs,
            providerId: selectedProviderId,
            model: selectedModel,
            selectedNodeIds: selectedIds,
            bridgeUrl: bridgeStatus?.authorized ? cfg.bridgeUrl : undefined,
            bridgeToken: bridgeStatus?.authorized ? cfg.bridgeToken : undefined,
            apiKey: resolveSessionApiKey(selectedProviderId),
          });
          setAssistantCollapsed(false);
          subscribeToRun(res.run);
        }}
        providers={providers}
        sessionProviderKeys={sessionProviderKeys}
        onUpdateSessionProviderKeys={handleUpdateSessionProviderKeys}
        onRefreshProviders={() => void bootstrapWorkspace()}
        onGeneratePaidMedia={async ({ kind, prompt, elevenlabsApiKey }) => {
          const res = await studioApi.generateMedia({
            kind,
            prompt,
            confirmedCost: true,
            projectId: activeProject.id,
            elevenlabsApiKey,
          });
          setProjects((prev) =>
            prev.map((p) =>
              p.id === activeProject.id
                ? {
                    ...p,
                    artifacts: [...p.artifacts, res.artifact],
                    nodes: [...p.nodes, res.node],
                  }
                : p
            )
          );
        }}
        inspectedArtifact={inspectedArtifact}
        onRestoreVersion={async (artifactId, version) => {
          const res = await studioApi.restoreArtifactVersion(activeProject.id, artifactId, version);
          setProjects((prev) => prev.map((p) => (p.id === res.project.id ? res.project : p)));
          const updatedArt = res.project.artifacts.find((a) => a.id === artifactId) || null;
          setInspectedArtifact(updatedArt);
        }}
        onOpenNativeFile={async (filePath) => {
          await openNativeFileViaBridge(filePath);
        }}
        comments={comments}
        onGenerateShareLink={async (role) => {
          const res = await studioApi.shareProject(activeProject.id, role);
          setProjects((prev) => prev.map((p) => (p.id === res.project.id ? res.project : p)));
        }}
        onAddComment={async (payload) => {
          const res = await studioApi.addComment(activeProject.id, payload);
          setComments((prev) => [...prev, res.comment]);
        }}
        onResolveComment={async (commentId, resolved) => {
          const res = await studioApi.updateComment(commentId, { resolved });
          setComments((prev) => prev.map((c) => (c.id === commentId ? res.comment : c)));
        }}
        onStageMediaNode={handleStageMediaNode}
        runs={runsHistory}
        wsConnected={wsConnected}
        syncingNodeIds={syncingNodeIds}
        onSyncNodeToApp={handleSyncNodeToApp}
        onSyncAllFilesToApps={handleSyncAllFilesToApps}
      />
    </div>
  );
};

export default JottingLabsStudio;
