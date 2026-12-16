import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  Send,
  Trash2,
  Copy,
  Check,
  Code,
  Calculator,
  FileText,
  Globe,
  Brain,
  Paperclip,
  X,
  Square,
  ExternalLink,
  Layers,
  FilePlus2,
  PlusSquare,
  Image as ImageIcon,
  Wand2,
  Plus,
  ChevronDown,
  ChevronRight,
  Cpu,
  SlidersHorizontal,
  Sparkles,
  Bot,
  FolderSearch,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Play,
  ShieldCheck,
  Activity,
  RefreshCw,
  Terminal,
  Unplug,
  Zap,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { Attachment, JotDocument, Workspace, Flashcard, UnisonUser } from '../types';
import { FormattedContent } from './FormattedContent';
import { buildFullWorkspaceContext } from '../utils/aiContextBuilder';
import {
  AiProviderConfig,
  LocalOllamaModelInfo,
  autoDetectLocalOllamaModels,
  getActiveProviderStorageKey,
  loadSavedProviders,
  saveCustomProviders,
  sendProviderChatRequest,
} from '../utils/aiProviders';
import {
  WorkspaceAgentAction,
  WorkspaceToolActionType,
  buildWorkspaceAgentSystemInstruction,
  executeWorkspaceReadTool,
  parseWorkspaceActionsFromResponse,
} from '../utils/aiWorkspaceAgent';
import { ProviderSettingsModal } from './ProviderSettingsModal';

export interface AiChatSource {
  title: string;
  uri: string;
}

export interface AiChatAttachment {
  id: string;
  name: string;
  mimeType: string;
  data: string;
  previewUrl?: string;
}

export interface WorkspaceMutationRequest {
  type: WorkspaceToolActionType;
  payload: Record<string, any>;
}

export interface WorkspaceMutationResult {
  ok: boolean;
  summary: string;
  targetDocId?: string;
}

export interface AiChatMessage {
  id: string;
  sender: 'user' | 'ai';
  text: string;
  timestamp: string;
  model?: string;
  providerName?: string;
  sources?: AiChatSource[];
  attachmentNames?: string[];
  isError?: boolean;
  readTraces?: string[];
  actions?: WorkspaceAgentAction[];
  appliedActionIds?: string[];
}

interface AiChatbotProps {
  currentDocument?: JotDocument;
  allDocs?: JotDocument[];
  workspaces?: Workspace[];
  activeWorkspaceId?: string;
  attachments?: Attachment[];
  flashcards?: Flashcard[];
  user?: UnisonUser | null;
  onApplyAction?: (actionType: string, payload: Record<string, any>) => void;
  onWorkspaceMutation?: (
    mutation: WorkspaceMutationRequest
  ) => Promise<WorkspaceMutationResult> | WorkspaceMutationResult;
  onSelectDocument?: (docId: string) => void;
  onClose?: () => void;
}

const MAX_ATTACHMENT_BYTES = 4 * 1024 * 1024;
const MAX_READ_HOPS = 2;

const QUICK_STARTERS = [
  {
    id: 'synth',
    label: 'Synthesize Workspace',
    icon: Layers,
    prompt:
      'Analyze my workspace notes and synthesize the key connections, gaps, and next action items.',
  },
  {
    id: 'summarize',
    label: 'Summarize Active Note',
    icon: FileText,
    prompt:
      'Summarize the active note into structured headings, bullet points, and KaTeX formulas where helpful.',
  },
  {
    id: 'code',
    label: 'Generate Code',
    icon: Code,
    prompt:
      'Write a clean, well-commented implementation relevant to the active note with time and space complexity.',
  },
  {
    id: 'math',
    label: 'Derive Math Proof',
    icon: Calculator,
    prompt:
      'Derive a step-by-step mathematical proof or formula breakdown relevant to this note using KaTeX.',
  },
];

const createWelcomeMessage = (
  docTitle: string,
  docCount: number,
  provider: AiProviderConfig
): AiChatMessage => ({
  id: 'msg-welcome',
  sender: 'ai',
  text: `Workspace assistant ready with context across **${docTitle}** (${docCount} notebook${
    docCount === 1 ? '' : 's'
  } indexed).

Ask questions across your vault, inspect any note or attachment, run multi-step code or KaTeX derivations, or ask me to edit blocks, organize tags, and create study notes using [[Document Title]] references.`,
  timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
  model: provider.model,
  providerName: provider.name,
});

export const AiChatbot: React.FC<AiChatbotProps> = ({
  currentDocument,
  allDocs = [],
  workspaces = [],
  activeWorkspaceId,
  attachments: workspaceAttachments = [],
  flashcards = [],
  user,
  onApplyAction,
  onWorkspaceMutation,
  onSelectDocument,
}) => {
  const storageKey = `jottings_ai_chat_${user?.id || 'default'}`;
  const customPromptsKey = `jottinglabs_custom_prompts_${user?.id || 'default'}`;
  const autoApplyKey = `jottinglabs_ai_auto_apply_${user?.id || 'default'}`;

  const [providers, setProviders] = useState<AiProviderConfig[]>(() => loadSavedProviders(user?.id));
  const [activeProviderId, setActiveProviderId] = useState<string>(() => {
    const loaded = loadSavedProviders(user?.id);
    try {
      const saved = window.localStorage?.getItem(getActiveProviderStorageKey(user?.id));
      if (saved && loaded.some((p) => p.id === saved)) return saved;
    } catch {
      // ignore
    }
    return loaded[0]?.id || '';
  });

  // On-device Ollama auto-detection state
  const [ollamaScanning, setOllamaScanning] = useState(false);
  const [ollamaReachable, setOllamaReachable] = useState(false);
  const [ollamaBaseUrl, setOllamaBaseUrl] = useState('http://localhost:11434');
  const [detectedOllamaModels, setDetectedOllamaModels] = useState<LocalOllamaModelInfo[]>([]);
  const [selectedOllamaModelName, setSelectedOllamaModelName] = useState('');
  const [ollamaScanMessage, setOllamaScanMessage] = useState<string>(
    'Scanning your device for local Ollama models...'
  );

  const scanLocalOllama = async () => {
    setOllamaScanning(true);
    try {
      const res = await autoDetectLocalOllamaModels();
      setOllamaReachable(res.ok);
      setOllamaBaseUrl(res.baseUrl || 'http://localhost:11434');
      setDetectedOllamaModels(res.models || []);
      setOllamaScanMessage(res.message);
      if (res.models && res.models.length > 0) {
        setSelectedOllamaModelName((prev) =>
          res.models.some((m) => m.name === prev) ? prev : res.models[0].name
        );
      } else {
        setSelectedOllamaModelName('');
      }
    } catch {
      setOllamaReachable(false);
      setDetectedOllamaModels([]);
      setOllamaScanMessage('Could not detect local Ollama on localhost:11434.');
    } finally {
      setOllamaScanning(false);
    }
  };

  useEffect(() => {
    void scanLocalOllama();
  }, []);

  useEffect(() => {
    const loaded = loadSavedProviders(user?.id);
    setProviders(loaded);
    try {
      const savedId = window.localStorage?.getItem(getActiveProviderStorageKey(user?.id));
      if (savedId && loaded.some((p) => p.id === savedId)) {
        setActiveProviderId(savedId);
      } else {
        setActiveProviderId(loaded[0]?.id || '');
      }
    } catch {
      setActiveProviderId(loaded[0]?.id || '');
    }
  }, [user?.id]);

  const activeProvider: AiProviderConfig | null = useMemo(
    () => providers.find((p) => p.id === activeProviderId) || null,
    [providers, activeProviderId]
  );

  useEffect(() => {
    try {
      const key = getActiveProviderStorageKey(user?.id);
      if (activeProvider?.id) {
        window.localStorage?.setItem(key, activeProvider.id);
      } else {
        window.localStorage?.removeItem(key);
      }
    } catch {
      // ignore
    }
  }, [activeProvider?.id, user?.id]);

  const [messages, setMessages] = useState<AiChatMessage[]>(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const saved = window.localStorage.getItem(storageKey);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) {
            const cleaned = parsed.filter(
              (m: AiChatMessage) =>
                m &&
                m.model !== 'gemini-4-hydrogen' &&
                m.providerName !== 'Gemini 4 Hydrogen' &&
                !(m.id === 'msg-welcome' && !activeProvider)
            );
            if (cleaned.length > 0) return cleaned;
          }
        }
      }
    } catch {
      // ignore
    }
    return activeProvider
      ? [
          createWelcomeMessage(
            currentDocument?.title || 'Active Note',
            allDocs.length,
            activeProvider
          ),
        ]
      : [];
  });

  const formatOllamaSize = (bytes?: number) => {
    if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return '';
    const gb = bytes / 1024 ** 3;
    if (gb >= 1) return `${gb.toFixed(1)} GB`;
    return `${Math.round(bytes / 1024 ** 2)} MB`;
  };

  const handleConnectOllamaModel = (modelName: string, baseUrlOverride?: string) => {
    const cleanModel = modelName.trim();
    if (!cleanModel) return;
    const effectiveBase = (baseUrlOverride || ollamaBaseUrl || 'http://localhost:11434').trim();
    const existing = providers.find(
      (p) => p.kind === 'ollama' && p.model === cleanModel
    );
    const nextConfig: AiProviderConfig = existing || {
      id: `ollama-local-${cleanModel.replace(/[^a-zA-Z0-9_-]/g, '_')}`,
      name: `Ollama · ${cleanModel}`,
      kind: 'ollama',
      baseUrl: effectiveBase,
      model: cleanModel,
      authType: 'none',
      useServerProxy: false,
    };
    handleSaveProvider(nextConfig);
    setActiveProviderId(nextConfig.id);
    setSelectedOllamaModelName(cleanModel);
    setIsModelMenuOpen(false);
    setMessages((prev) =>
      prev.length === 0
        ? [createWelcomeMessage(currentDocument?.title || 'Active Note', allDocs.length, nextConfig)]
        : prev
    );
  };

  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [activeToolBanner, setActiveToolBanner] = useState<string | null>(null);
  const [contextScope, setContextScope] = useState<'workspace' | 'document' | 'none'>('workspace');
  const [useWebSearch, setUseWebSearch] = useState(false);
  const [deepThinking, setDeepThinking] = useState(false);
  const [agentToolsEnabled, setAgentToolsEnabled] = useState(true);
  const [autoApplyEdits, setAutoApplyEdits] = useState<boolean>(() => {
    try {
      return window.localStorage?.getItem(autoApplyKey) === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      window.localStorage?.setItem(autoApplyKey, String(autoApplyEdits));
    } catch {
      // ignore
    }
  }, [autoApplyEdits, autoApplyKey]);

  const [attachments, setAttachments] = useState<AiChatAttachment[]>([]);
  const [attachmentNotice, setAttachmentNotice] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [appliedActionKey, setAppliedActionKey] = useState<string | null>(null);

  const [isModelMenuOpen, setIsModelMenuOpen] = useState(false);
  const [isProviderModalOpen, setIsProviderModalOpen] = useState(false);
  const [isPromptsOpen, setIsPromptsOpen] = useState(false);
  const [isDiagnosticsOpen, setIsDiagnosticsOpen] = useState(false);
  const [expandedTraces, setExpandedTraces] = useState<Record<string, boolean>>({});

  const [customPrompts, setCustomPrompts] = useState<Array<{ id: string; label: string; prompt: string }>>(() => {
    try {
      const saved = window.localStorage?.getItem(customPromptsKey);
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [isAddingPrompt, setIsAddingPrompt] = useState(false);
  const [customPromptLabel, setCustomPromptLabel] = useState('');
  const [customPromptText, setCustomPromptText] = useState('');

  useEffect(() => {
    try {
      window.localStorage?.setItem(customPromptsKey, JSON.stringify(customPrompts));
    } catch {
      // ignore
    }
  }, [customPrompts, customPromptsKey]);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const modelMenuRef = useRef<HTMLDivElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!isModelMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (modelMenuRef.current && !modelMenuRef.current.contains(e.target as Node)) {
        setIsModelMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [isModelMenuOpen]);

  useEffect(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage && !isLoading) {
        window.localStorage.setItem(storageKey, JSON.stringify(messages.slice(-40)));
      }
    } catch {
      // ignore
    }
  }, [messages, isLoading, storageKey]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  const handleSaveProvider = (nextConfig: AiProviderConfig) => {
    setProviders((prev) => {
      const exists = prev.some((p) => p.id === nextConfig.id);
      const updated = exists
        ? prev.map((p) => (p.id === nextConfig.id ? nextConfig : p))
        : [...prev, nextConfig];
      saveCustomProviders(updated, user?.id);
      return updated;
    });
  };

  const handleDeleteProvider = (id: string) => {
    setProviders((prev) => {
      const updated = prev.filter((p) => p.id !== id);
      saveCustomProviders(updated, user?.id);
      if (activeProviderId === id) {
        setActiveProviderId(updated[0]?.id || '');
      }
      return updated;
    });
  };

  const handleFilesSelected = async (files: FileList | File[]) => {
    setAttachmentNotice(null);
    const list = Array.from(files);
    for (const file of list) {
      if (attachments.length >= 4) {
        setAttachmentNotice('Maximum 4 attachments per message.');
        break;
      }
      if (file.size > MAX_ATTACHMENT_BYTES) {
        setAttachmentNotice(`"${file.name}" exceeds 4 MB limit.`);
        continue;
      }
      const isSupported =
        file.type.startsWith('image/') ||
        file.type === 'application/pdf' ||
        file.type.startsWith('text/');
      if (!isSupported) {
        setAttachmentNotice(
          `Unsupported file type "${file.type || file.name}". Use PNG, JPG, WEBP, PDF, or text.`
        );
        continue;
      }

      const dataUrl: string = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read file'));
        reader.readAsDataURL(file);
      });

      const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
      setAttachments((prev) => [
        ...prev,
        {
          id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: file.name,
          mimeType: file.type || 'application/octet-stream',
          data: base64,
          previewUrl: file.type.startsWith('image/') ? dataUrl : undefined,
        },
      ]);
    }
  };

  const handlePaste = async (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const imageFiles: File[] = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const f = item.getAsFile();
        if (f) imageFiles.push(f);
      }
    }
    if (imageFiles.length > 0) {
      e.preventDefault();
      await handleFilesSelected(imageFiles);
    }
  };

  const handleStopStreaming = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setActiveToolBanner(null);
    setIsLoading(false);
  };

  const runSingleWriteAction = async (
    action: WorkspaceAgentAction,
    messageId?: string
  ): Promise<boolean> => {
    let ok = false;
    if (onWorkspaceMutation) {
      const res = await onWorkspaceMutation({
        type: action.type,
        payload: action.payload,
      });
      ok = Boolean(res?.ok);
    } else if (onApplyAction) {
      const mappedType =
        action.type === 'insert_blocks'
          ? 'add_markdown'
          : action.type === 'rename_document'
          ? 'update_title'
          : action.type;
      onApplyAction(mappedType, {
        ...action.payload,
        content: action.payload.markdown || action.payload.content || '',
      });
      ok = true;
    }

    if (ok && messageId) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId
            ? {
                ...m,
                appliedActionIds: Array.from(new Set([...(m.appliedActionIds || []), action.id])),
              }
            : m
        )
      );
    }
    return ok;
  };

  const handleApplyAllWriteActions = async (message: AiChatMessage) => {
    const pending = (message.actions || []).filter(
      (a) => a.kind === 'write' && !(message.appliedActionIds || []).includes(a.id)
    );
    for (const act of pending) {
      await runSingleWriteAction(act, message.id);
    }
  };

  const handleSendMessage = async (customPrompt?: string) => {
    const textToSend = (customPrompt || input).trim();
    if (!textToSend || isLoading || !activeProvider) return;

    const currentAttachments = [...attachments];
    const providerUsed = activeProvider;
    const userMsg: AiChatMessage = {
      id: `user-${Date.now()}`,
      sender: 'user',
      text: textToSend,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      attachmentNames: currentAttachments.map((a) => a.name),
    };

    const baseHistory = messages
      .filter((m) => m.id !== 'msg-welcome' && !m.isError && m.text.trim().length > 0)
      .slice(-18)
      .map((m) => ({
        role: m.sender === 'user' ? ('user' as const) : ('model' as const),
        text: m.text,
      }));

    const streamingMsgId = `ai-${Date.now()}`;
    const placeholderAiMsg: AiChatMessage = {
      id: streamingMsgId,
      sender: 'ai',
      text: '',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      model: providerUsed.model,
      providerName: providerUsed.name,
    };

    setMessages((prev) => [...prev, userMsg, placeholderAiMsg]);
    if (!customPrompt) setInput('');
    setAttachments([]);
    setAttachmentNotice(null);
    setIsPromptsOpen(false);
    setIsLoading(true);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      let contextPayload = '';
      if (contextScope !== 'none') {
        contextPayload = buildFullWorkspaceContext({
          currentDocument,
          allDocs,
          workspaces,
          activeWorkspaceId,
          flashcards,
          user,
          scope: contextScope === 'workspace' ? 'workspace' : 'document',
          userQuery: textToSend,
        });
      }

      const systemInstruction = buildWorkspaceAgentSystemInstruction({
        providerName: providerUsed.name,
        agentToolsEnabled: agentToolsEnabled && contextScope !== 'none',
        contextScope,
      });

      const snapshot = {
        currentDocument,
        allDocs,
        workspaces,
        activeWorkspaceId,
        attachments: workspaceAttachments,
        flashcards,
      };

      const readTraces: string[] = [];
      let currentPrompt = textToSend;
      let runningHistory = [...baseHistory];
      let latestSources: AiChatSource[] = [];
      let latestModel = providerUsed.model;
      let finalCleanText = '';
      let finalWriteActions: WorkspaceAgentAction[] = [];

      for (let hop = 0; hop <= MAX_READ_HOPS; hop++) {
        let hopRawText = '';

        const result = await sendProviderChatRequest({
          provider: providerUsed,
          prompt: currentPrompt,
          context: contextPayload,
          history: runningHistory,
          attachments:
            hop === 0
              ? currentAttachments.map((a) => ({
                  mimeType: a.mimeType,
                  data: a.data,
                  name: a.name,
                }))
              : [],
          useWebSearch: providerUsed.kind === 'gemini-builtin' && useWebSearch,
          deepThinking: providerUsed.kind === 'gemini-builtin' && deepThinking,
          systemInstruction,
          signal: controller.signal,
          callbacks: {
            onChunk: (partial) => {
              hopRawText = partial;
              // Hide raw tool JSON blocks while streaming if clean prose is visible
              const liveDisplay = partial
                .replace(/```(?:jotting-tool|jotting_tool|jotting-action)[\s\S]*?(?:```|$)/gi, '')
                .replace(/\n{3,}/g, '\n\n')
                .trim();
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === streamingMsgId
                    ? {
                        ...m,
                        text: liveDisplay || (hop > 0 ? finalCleanText : ''),
                        readTraces: readTraces.length > 0 ? [...readTraces] : undefined,
                      }
                    : m
                )
              );
            },
            onSources: (srcs) => {
              latestSources = srcs;
            },
          },
        });

        latestModel = result.modelUsed || latestModel;
        if (result.sources.length > 0) latestSources = result.sources;
        const rawOut = result.fullText || hopRawText;
        const parsed = parseWorkspaceActionsFromResponse(rawOut);
        const readActions = parsed.actions.filter((a) => a.kind === 'read');
        const writeActions = parsed.actions.filter((a) => a.kind === 'write');

        if (parsed.cleanText) {
          finalCleanText = parsed.cleanText;
        }
        if (writeActions.length > 0) {
          finalWriteActions = [...finalWriteActions, ...writeActions];
        }

        // Execute multi-hop workspace read tools automatically when requested
        if (readActions.length > 0 && hop < MAX_READ_HOPS && agentToolsEnabled) {
          const toolOutputs: string[] = [];
          for (const readAct of readActions) {
            setActiveToolBanner(readAct.label);
            readTraces.push(readAct.label);
            const toolOutput = executeWorkspaceReadTool(readAct, snapshot);
            toolOutputs.push(`### Tool Result (${readAct.label})\n${toolOutput}`);
          }
          setActiveToolBanner(null);

          runningHistory = [
            ...runningHistory,
            { role: 'user', text: currentPrompt },
            { role: 'model', text: rawOut },
          ];
          currentPrompt = `Workspace tool results:\n\n${toolOutputs.join(
            '\n\n'
          )}\n\nNow continue and respond directly to the user request (or emit write \`\`\`jotting-tool\`\`\` blocks if workspace edits are needed).`;
          continue;
        }

        break;
      }

      const appliedIds: string[] = [];
      if (autoApplyEdits && finalWriteActions.length > 0) {
        for (const writeAct of finalWriteActions) {
          setActiveToolBanner(`Applying: ${writeAct.label}`);
          const ok = await runSingleWriteAction(writeAct);
          if (ok) appliedIds.push(writeAct.id);
        }
        setActiveToolBanner(null);
      }

      const fallbackNotice =
        !finalCleanText && finalWriteActions.length > 0
          ? `Prepared ${finalWriteActions.length} workspace update${
              finalWriteActions.length === 1 ? '' : 's'
            } below.`
          : 'Empty response received.';

      setMessages((prev) =>
        prev.map((m) =>
          m.id === streamingMsgId
            ? {
                ...m,
                text: finalCleanText || fallbackNotice,
                model: latestModel,
                providerName: providerUsed.name,
                sources: latestSources.length > 0 ? latestSources : undefined,
                readTraces: readTraces.length > 0 ? readTraces : undefined,
                actions: finalWriteActions.length > 0 ? finalWriteActions : undefined,
                appliedActionIds: appliedIds.length > 0 ? appliedIds : undefined,
              }
            : m
        )
      );
    } catch (err: any) {
      setActiveToolBanner(null);
      if (err?.name === 'AbortError') {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === streamingMsgId && !m.text
              ? { ...m, text: '_Generation stopped._', isError: false }
              : m
          )
        );
      } else {
        const messageText = err?.message || `Unable to reach ${providerUsed.name}.`;
        setMessages((prev) =>
          prev.map((m) =>
            m.id === streamingMsgId
              ? {
                  ...m,
                  text: `**Request Error (${providerUsed.name}):** ${messageText}`,
                  model: providerUsed.model,
                  providerName: providerUsed.name,
                  isError: true,
                }
              : m
          )
        );
      }
    } finally {
      abortControllerRef.current = null;
      setActiveToolBanner(null);
      setIsLoading(false);
    }
  };

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleLegacyFooterAction = (
    type: 'add_markdown' | 'create_document',
    payload: Record<string, string>,
    key: string
  ) => {
    if (onWorkspaceMutation) {
      onWorkspaceMutation({
        type: type === 'add_markdown' ? 'insert_blocks' : 'create_document',
        payload:
          type === 'add_markdown'
            ? { docIdOrTitle: 'active', position: 'end', markdown: payload.content }
            : { title: payload.title, markdown: payload.content },
      });
    } else if (onApplyAction) {
      onApplyAction(type, payload);
    }
    setAppliedActionKey(key);
    setTimeout(() => setAppliedActionKey(null), 2400);
  };

  const handleClearHistory = () => {
    const welcome = activeProvider
      ? [
          createWelcomeMessage(
            currentDocument?.title || 'Active Note',
            allDocs.length,
            activeProvider
          ),
        ]
      : [];
    setMessages(welcome);
    try {
      window.localStorage?.removeItem(storageKey);
    } catch {
      // ignore
    }
  };

  const extractSuggestedTitle = (markdownText: string) => {
    const headingMatch = markdownText.match(/^#{1,3}\s+(.+)$/m);
    if (headingMatch?.[1]) return headingMatch[1].replace(/[*`]/g, '').trim().slice(0, 80);
    const firstLine = markdownText.split('\n').find((l) => l.trim().length > 0) || 'AI Generated Note';
    return firstLine.replace(/[*`#]/g, '').trim().slice(0, 60) || 'AI Generated Note';
  };

  const isBuiltinGemini = activeProvider?.kind === 'gemini-builtin';
  const ProviderBadgeIcon = !activeProvider
    ? Unplug
    : activeProvider.kind === 'gemini-builtin'
    ? Sparkles
    : activeProvider.kind === 'ollama' || activeProvider.kind === 'local-openai'
    ? Cpu
    : activeProvider.kind === 'custom-webhook'
    ? Bot
    : Globe;

  return (
    <div className="flex flex-col h-full bg-slate-50 dark:bg-[#0b0d13] text-slate-900 dark:text-slate-100 select-none">
      {/* Clean Single-Row Assistant Header (Fits 340px cleanly) */}
      <div className="bg-white dark:bg-[#10121a] border-b border-slate-200 dark:border-white/[0.08] px-3 py-2 flex items-center justify-between gap-2 shrink-0">
        {/* Provider & Model Switcher */}
        <div className="relative min-w-0 flex-1" ref={modelMenuRef}>
          <button
            type="button"
            onClick={() => setIsModelMenuOpen((v) => !v)}
            className="w-full max-w-full flex items-center gap-2 px-2 py-1 rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors text-left cursor-pointer"
            title="Switch active AI model or connect on-device Ollama"
          >
            <ProviderBadgeIcon
              className={`w-3.5 h-3.5 shrink-0 ${
                activeProvider
                  ? 'text-indigo-600 dark:text-indigo-400'
                  : 'text-amber-500 dark:text-amber-400'
              }`}
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1">
                <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                  {activeProvider ? activeProvider.name : 'No Chatbot Connected'}
                </span>
                <ChevronDown className="w-3 h-3 text-slate-400 dark:text-slate-500 shrink-0" />
              </div>
              <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 truncate">
                {activeProvider ? (
                  <>
                    {activeProvider.model}
                    {contextScope === 'workspace'
                      ? ` · ${allDocs.length} notes`
                      : contextScope === 'document'
                      ? ' · Active note'
                      : ' · No context'}
                  </>
                ) : ollamaScanning ? (
                  'Scanning local Ollama...'
                ) : detectedOllamaModels.length > 0 ? (
                  `${detectedOllamaModels.length} local Ollama model${detectedOllamaModels.length === 1 ? '' : 's'} detected`
                ) : (
                  'Connect Ollama or API'
                )}
              </div>
            </div>
          </button>

          <AnimatePresence>
            {isModelMenuOpen && (
              <motion.div
                initial={{ opacity: 0, y: 4, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 4, scale: 0.98 }}
                transition={{ duration: 0.14 }}
                className="absolute left-0 top-full mt-1.5 w-72 rounded-xl border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#141722] shadow-xl z-50 overflow-hidden py-1"
              >
                {/* Detected On-Device Ollama Models Section */}
                <div className="px-3 py-1.5 flex items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 flex items-center gap-1">
                    <Cpu className="w-3 h-3 text-emerald-500" />
                    On-Device Ollama
                  </span>
                  <button
                    type="button"
                    onClick={() => void scanLocalOllama()}
                    disabled={ollamaScanning}
                    className="text-[10px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-2.5 h-2.5 ${ollamaScanning ? 'animate-spin' : ''}`} />
                    <span>{ollamaScanning ? 'Scanning...' : 'Scan'}</span>
                  </button>
                </div>

                {detectedOllamaModels.length > 0 ? (
                  <div className="max-h-40 overflow-y-auto custom-scrollbar">
                    {detectedOllamaModels.map((m) => {
                      const isCurrent =
                        activeProvider?.kind === 'ollama' && activeProvider.model === m.name;
                      const meta = [m.parameterSize, m.quantization, formatOllamaSize(m.size)]
                        .filter(Boolean)
                        .join(' · ');
                      return (
                        <button
                          key={m.name}
                          type="button"
                          onClick={() => handleConnectOllamaModel(m.name)}
                          className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
                            isCurrent
                              ? 'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-200'
                              : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.05]'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono font-medium truncate">{m.name}</span>
                              {m.running && (
                                <span className="text-[9px] font-semibold px-1 py-0.5 rounded bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 shrink-0">
                                  Running
                                </span>
                              )}
                            </div>
                            {meta && (
                              <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                                {meta}
                              </div>
                            )}
                          </div>
                          {isCurrent && (
                            <Check className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="px-3 py-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {ollamaScanning
                      ? 'Checking localhost:11434...'
                      : 'No local Ollama models detected yet.'}
                  </div>
                )}

                {/* Saved Custom Providers */}
                {providers.length > 0 && (
                  <>
                    <div className="border-t border-slate-200 dark:border-white/[0.08] mt-1 pt-1 px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                      Saved Connections
                    </div>
                    <div className="max-h-36 overflow-y-auto custom-scrollbar">
                      {providers.map((p) => {
                        const selected = p.id === activeProvider?.id;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => {
                              setActiveProviderId(p.id);
                              setIsModelMenuOpen(false);
                            }}
                            className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
                              selected
                                ? 'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-200'
                                : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.05]'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="font-medium truncate">{p.name}</div>
                              <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 truncate">
                                {p.model}
                              </div>
                            </div>
                            {selected && (
                              <Check className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}

                <div className="border-t border-slate-200 dark:border-white/[0.08] mt-1 pt-1 px-1.5 pb-1 space-y-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setIsModelMenuOpen(false);
                      setIsProviderModalOpen(true);
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Connect Ollama, API, or Chatbot...</span>
                  </button>
                  {activeProvider && (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveProviderId('');
                        setIsModelMenuOpen(false);
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.05] flex items-center gap-1.5 cursor-pointer"
                    >
                      <Unplug className="w-3.5 h-3.5" />
                      <span>Disconnect Chatbot</span>
                    </button>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Concise Header Utility Actions */}
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setIsDiagnosticsOpen((v) => !v);
              setIsPromptsOpen(false);
            }}
            title="Chatbox Diagnostic Report"
            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
              isDiagnosticsOpen
                ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06]'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => {
              setIsPromptsOpen((v) => !v);
              setIsDiagnosticsOpen(false);
            }}
            title="Prompt library & custom templates"
            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
              isPromptsOpen
                ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06]'
            }`}
          >
            <Wand2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setIsProviderModalOpen(true)}
            title="Model & API Integrations (Ollama, OpenAI, Claude, Custom Bot)"
            className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={handleClearHistory}
            title="New Conversation"
            className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Live Chatbox Diagnostic Report Drawer */}
      <AnimatePresence>
        {isDiagnosticsOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="bg-white dark:bg-[#0f1119] border-b border-slate-200 dark:border-white/[0.08] overflow-hidden shrink-0"
          >
            <div className="p-3 space-y-2.5 text-[11px]">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                  <Activity className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>Chatbox Diagnostic Report</span>
                </div>
                <button
                  type="button"
                  onClick={() => setIsDiagnosticsOpen(false)}
                  className="text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="divide-y divide-slate-200/80 dark:divide-white/[0.07] rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#0a0c12]">
                <div className="px-2.5 py-2 flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Active Engine</span>
                  <span className="font-mono font-medium text-slate-900 dark:text-slate-100 truncate">
                    {activeProvider ? `${activeProvider.name} (${activeProvider.model})` : 'None connected'}
                  </span>
                </div>
                <div className="px-2.5 py-2 flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Saved Integrations</span>
                  <button
                    type="button"
                    onClick={() => {
                      setIsDiagnosticsOpen(false);
                      setIsProviderModalOpen(true);
                    }}
                    className="font-mono text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                  >
                    {providers.length} configured · Manage
                  </button>
                </div>
                <div className="px-2.5 py-2 flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Read Index</span>
                  <span className="font-mono text-slate-800 dark:text-slate-200">
                    {allDocs.length} notes · {workspaceAttachments.length} files · {flashcards.length} cards
                  </span>
                </div>
                <div className="px-2.5 py-2 flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Write Agent</span>
                  <span className="font-mono text-emerald-700 dark:text-emerald-300">
                    {onWorkspaceMutation
                      ? autoApplyEdits
                        ? 'Auto-Edit + Undo'
                        : 'Review Apply + Undo'
                      : 'Insert-only'}
                  </span>
                </div>
                <div className="px-2.5 py-2 flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Theme &amp; Typography</span>
                  <span className="font-mono text-emerald-700 dark:text-emerald-300">
                    Dual Light/Dark OK
                  </span>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Collapsible Prompts & Presets Drawer (No clipped horizontal pill scrollbar) */}
      <AnimatePresence>
        {isPromptsOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="bg-white dark:bg-[#0f1119] border-b border-slate-200 dark:border-white/[0.08] overflow-hidden shrink-0"
          >
            <div className="p-2.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Prompt Presets
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (!isAddingPrompt && input.trim()) setCustomPromptText(input.trim());
                    setIsAddingPrompt((v) => !v);
                  }}
                  className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>{isAddingPrompt ? 'Cancel' : 'New Preset'}</span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                {QUICK_STARTERS.map((preset) => {
                  const Icon = preset.icon;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleSendMessage(preset.prompt)}
                      className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-white/[0.03] hover:bg-slate-100 dark:hover:bg-white/[0.07] text-left flex items-center gap-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 transition-colors cursor-pointer min-w-0"
                    >
                      <Icon className="w-3 h-3 text-indigo-600 dark:text-indigo-400 shrink-0" />
                      <span className="truncate">{preset.label}</span>
                    </button>
                  );
                })}
              </div>

              {customPrompts.length > 0 && (
                <div className="space-y-1 pt-1 border-t border-slate-200/80 dark:border-white/[0.06]">
                  {customPrompts.map((cp) => (
                    <div
                      key={cp.id}
                      className="flex items-center justify-between gap-1 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02] px-2 py-1"
                    >
                      <button
                        type="button"
                        onClick={() => handleSendMessage(cp.prompt)}
                        className="flex-1 text-left text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:text-indigo-600 dark:hover:text-indigo-300 truncate cursor-pointer"
                        title={cp.prompt}
                      >
                        {cp.label}
                      </button>
                      <button
                        type="button"
                        onClick={() => setCustomPrompts((prev) => prev.filter((item) => item.id !== cp.id))}
                        className="p-0.5 text-slate-400 hover:text-rose-500 cursor-pointer"
                        title="Delete preset"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {isAddingPrompt && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const label = customPromptLabel.trim();
                    const prompt = customPromptText.trim();
                    if (!label || !prompt) return;
                    setCustomPrompts((prev) => [{ id: `cp-${Date.now()}`, label, prompt }, ...prev]);
                    setCustomPromptLabel('');
                    setCustomPromptText('');
                    setIsAddingPrompt(false);
                  }}
                  className="pt-1.5 border-t border-slate-200 dark:border-white/[0.08] space-y-1.5"
                >
                  <input
                    type="text"
                    value={customPromptLabel}
                    onChange={(e) => setCustomPromptLabel(e.target.value)}
                    placeholder="Preset name (e.g. Exam Prep)"
                    required
                    className="w-full bg-white dark:bg-[#090b10] border border-slate-200 dark:border-white/[0.12] focus:border-indigo-500 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none"
                  />
                  <textarea
                    rows={2}
                    value={customPromptText}
                    onChange={(e) => setCustomPromptText(e.target.value)}
                    placeholder="Enter reusable instruction prompt..."
                    required
                    className="w-full bg-white dark:bg-[#090b10] border border-slate-200 dark:border-white/[0.12] focus:border-indigo-500 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-white resize-none focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="w-full py-1.5 rounded-lg bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer"
                  >
                    Save Preset
                  </button>
                </form>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Clean Editorial Thread Body */}
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-4 custom-scrollbar min-h-0">
        {!activeProvider ? (
          <div className="h-full flex flex-col justify-center py-4">
            <div className="rounded-2xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#11141e] p-4 shadow-sm space-y-4">
              {/* Disconnected Notice Header */}
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 flex items-center justify-center shrink-0">
                  <Unplug className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                    No Chatbot Connected
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                    JottingLabs runs privacy-first with no built-in cloud bot. Connect an on-device{' '}
                    <span className="font-semibold text-slate-700 dark:text-slate-200">Ollama</span>{' '}
                    model below or bring your own API key.
                  </p>
                </div>
              </div>

              {/* On-Device Ollama Auto-Detect & Dropdown Panel */}
              <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/90 dark:bg-[#0b0e15] p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        ollamaScanning
                          ? 'bg-amber-400 animate-pulse'
                          : ollamaReachable && detectedOllamaModels.length > 0
                          ? 'bg-emerald-500'
                          : 'bg-slate-400'
                      }`}
                    />
                    <span className="text-[11px] font-semibold text-slate-800 dark:text-slate-100 truncate">
                      {ollamaScanning
                        ? 'Detecting local Ollama models...'
                        : ollamaReachable && detectedOllamaModels.length > 0
                        ? `Ollama Detected (${detectedOllamaModels.length} model${
                            detectedOllamaModels.length === 1 ? '' : 's'
                          })`
                        : 'On-Device Ollama'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void scanLocalOllama()}
                    disabled={ollamaScanning}
                    className="px-2 py-1 rounded-md border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-white/[0.05] hover:bg-slate-100 dark:hover:bg-white/[0.1] text-[10.5px] font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 shrink-0"
                  >
                    <RefreshCw className={`w-3 h-3 ${ollamaScanning ? 'animate-spin' : ''}`} />
                    <span>{ollamaScanning ? 'Scanning' : 'Scan Device'}</span>
                  </button>
                </div>

                {detectedOllamaModels.length > 0 ? (
                  <div className="space-y-2">
                    <label className="block text-[10.5px] font-medium text-slate-500 dark:text-slate-400">
                      Choose a detected local model:
                    </label>
                    <select
                      value={selectedOllamaModelName}
                      onChange={(e) => setSelectedOllamaModelName(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 dark:border-white/[0.14] bg-white dark:bg-[#131724] px-2.5 py-2 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500 cursor-pointer"
                    >
                      {detectedOllamaModels.map((m) => {
                        const details = [
                          m.parameterSize,
                          m.quantization,
                          formatOllamaSize(m.size),
                          m.running ? 'Running' : null,
                        ]
                          .filter(Boolean)
                          .join(' · ');
                        return (
                          <option key={m.name} value={m.name}>
                            {details ? `${m.name} (${details})` : m.name}
                          </option>
                        );
                      })}
                    </select>
                    <button
                      type="button"
                      onClick={() =>
                        handleConnectOllamaModel(
                          selectedOllamaModelName || detectedOllamaModels[0].name
                        )
                      }
                      className="w-full py-2 px-3 rounded-lg bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Zap className="w-3.5 h-3.5" />
                      <span>Connect Local Model</span>
                    </button>
                  </div>
                ) : (
                  !ollamaScanning && (
                    <div className="space-y-2 text-[11px] text-slate-600 dark:text-slate-400">
                      <p className="leading-relaxed">{ollamaScanMessage}</p>
                      <div className="rounded-lg border border-dashed border-slate-300 dark:border-white/[0.12] bg-white dark:bg-[#090b10] p-2.5 space-y-1.5">
                        <div className="flex items-center gap-1.5 text-[10.5px] font-semibold text-slate-700 dark:text-slate-200">
                          <Terminal className="w-3 h-3 text-indigo-500" />
                          <span>Run Ollama locally on your machine:</span>
                        </div>
                        <code className="block font-mono text-[10.5px] px-2 py-1 rounded bg-slate-100 dark:bg-black/60 text-slate-800 dark:text-slate-200 select-all">
                          OLLAMA_ORIGINS=&quot;*&quot; ollama serve
                        </code>
                        <code className="block font-mono text-[10.5px] px-2 py-1 rounded bg-slate-100 dark:bg-black/60 text-slate-800 dark:text-slate-200 select-all">
                          ollama pull llama3.2
                        </code>
                      </div>
                    </div>
                  )
                )}
              </div>

              {/* Saved Providers Quick-Reconnect or Custom API */}
              <div className="space-y-1.5">
                {providers.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                      Saved Connections
                    </div>
                    {providers.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setActiveProviderId(p.id)}
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-white/[0.03] hover:border-indigo-400 dark:hover:border-indigo-500/50 text-left flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-slate-800 dark:text-slate-100 truncate">
                            {p.name}
                          </div>
                          <div className="text-[10px] font-mono text-slate-500 truncate">
                            {p.model}
                          </div>
                        </div>
                        <span className="text-[10.5px] font-semibold text-indigo-600 dark:text-indigo-400 shrink-0">
                          Connect
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setIsProviderModalOpen(true)}
                  className="w-full py-2 px-3 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-white/[0.04] hover:bg-slate-50 dark:hover:bg-white/[0.08] text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-500" />
                  <span>Connect Custom API (OpenAI, Claude, LM Studio)</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          messages.map((msg) => {
            const isAi = msg.sender === 'ai';
            const isCurrentlyStreaming =
              isLoading && msg.id === messages[messages.length - 1]?.id && isAi;
            const writeActions = (msg.actions || []).filter((a) => a.kind === 'write');
            const unappliedCount = writeActions.filter(
              (a) => !(msg.appliedActionIds || []).includes(a.id)
            ).length;

            if (!isAi) {
              return (
                <div key={msg.id} className="flex flex-col items-end space-y-1">
                  {msg.attachmentNames && msg.attachmentNames.length > 0 && (
                    <div className="flex flex-wrap justify-end gap-1 max-w-[90%]">
                      {msg.attachmentNames.map((name, idx) => (
                        <span
                          key={idx}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-200/80 dark:bg-white/[0.08] text-slate-700 dark:text-slate-300 text-[10px] font-mono"
                        >
                          <ImageIcon className="w-2.5 h-2.5" />
                          {name}
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="max-w-[90%] rounded-2xl rounded-tr-sm bg-slate-900 dark:bg-indigo-600 text-white px-3.5 py-2.5 text-xs leading-relaxed select-text shadow-xs whitespace-pre-wrap">
                    {msg.text}
                  </div>
                  <span className="text-[10px] font-mono text-slate-400 dark:text-slate-500 tabular-nums pr-1">
                    {msg.timestamp}
                  </span>
                </div>
              );
            }

            return (
              <div
                key={msg.id}
                className={`pb-3 border-b border-slate-200/75 dark:border-white/[0.06] last:border-b-0 space-y-2 ${
                  msg.isError
                    ? 'rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50/80 dark:bg-rose-950/20 p-3 text-rose-800 dark:text-rose-200'
                    : ''
                }`}
              >
                {/* Subtle Speaker Metadata Line */}
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                      {msg.providerName || activeProvider?.name || 'Assistant'}
                    </span>
                  {msg.model && (
                    <span className="font-mono text-[10px] text-slate-400 dark:text-slate-500 truncate">
                      {msg.model}
                    </span>
                  )}
                </div>
                <span className="font-mono text-[10px] text-slate-400 dark:text-slate-500 tabular-nums shrink-0">
                  {msg.timestamp}
                </span>
              </div>

              {/* Workspace Read Trace (when assistant queried notes/attachments) */}
              {msg.readTraces && msg.readTraces.length > 0 && (
                <div className="rounded-lg border border-slate-200/80 dark:border-white/[0.08] bg-white/80 dark:bg-white/[0.03] px-2.5 py-1.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedTraces((prev) => ({ ...prev, [msg.id]: !prev[msg.id] }))
                    }
                    className="w-full flex items-center justify-between gap-2 text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    <span className="flex items-center gap-1.5 truncate">
                      <FolderSearch className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                      <span className="truncate">
                        Inspected workspace ({msg.readTraces.length} step
                        {msg.readTraces.length === 1 ? '' : 's'})
                      </span>
                    </span>
                    <ChevronRight
                      className={`w-3.5 h-3.5 text-slate-400 transition-transform shrink-0 ${
                        expandedTraces[msg.id] ? 'rotate-90' : ''
                      }`}
                    />
                  </button>
                  {expandedTraces[msg.id] && (
                    <ul className="mt-1.5 pt-1.5 border-t border-slate-200/70 dark:border-white/[0.06] space-y-1 text-[10.5px] font-mono text-slate-500 dark:text-slate-400">
                      {msg.readTraces.map((trace, idx) => (
                        <li key={idx} className="truncate">
                          • {trace}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {/* Assistant Markdown Prose (Dual-theme crisp contrast, no !text-white) */}
              <div className="text-xs leading-relaxed text-slate-800 dark:text-slate-200 select-text [&_strong]:font-semibold [&_strong]:text-slate-950 dark:[&_strong]:text-white [&_b]:font-semibold [&_b]:text-slate-950 dark:[&_b]:text-white">
                {msg.text ? (
                  <FormattedContent
                    content={msg.text}
                    allDocs={allDocs}
                    onSelectDocument={onSelectDocument}
                  />
                ) : (
                  <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400 py-1">
                    <Loader2 className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 animate-spin" />
                    <span>{activeToolBanner || 'Thinking...'}</span>
                  </div>
                )}
              </div>

              {/* Welcome Quick Starters */}
              {msg.id === 'msg-welcome' && messages.length === 1 && (
                <div className="pt-1 space-y-2">
                  <div className="grid grid-cols-2 gap-1.5">
                    {QUICK_STARTERS.map((starter) => {
                      const Icon = starter.icon;
                      return (
                        <button
                          key={starter.id}
                          type="button"
                          onClick={() => handleSendMessage(starter.prompt)}
                          className="px-2.5 py-2 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-white dark:bg-white/[0.03] hover:border-indigo-300 dark:hover:border-indigo-500/40 hover:bg-indigo-50/40 dark:hover:bg-indigo-950/25 text-left flex items-center gap-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 transition-colors cursor-pointer min-w-0"
                        >
                          <Icon className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                          <span className="truncate">{starter.label}</span>
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsProviderModalOpen(true)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-dashed border-slate-300 dark:border-white/[0.14] hover:border-indigo-400 dark:hover:border-indigo-500/50 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-indigo-700 dark:hover:text-indigo-300 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Cpu className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                    <span>Connect Ollama, LM Studio, Custom API or Chatbot</span>
                  </button>
                </div>
              )}

              {/* Grounded Web Sources */}
              {msg.sources && msg.sources.length > 0 && (
                <div className="pt-1.5 space-y-1">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 flex items-center gap-1">
                    <Globe className="w-3 h-3 text-sky-600 dark:text-sky-400" />
                    <span>Sources</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {msg.sources.slice(0, 5).map((src, sIdx) => (
                      <a
                        key={sIdx}
                        href={src.uri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white dark:bg-white/[0.04] hover:bg-slate-100 dark:hover:bg-white/[0.08] border border-slate-200 dark:border-white/[0.1] text-[10.5px] text-sky-700 dark:text-sky-300 max-w-full truncate"
                        title={src.uri}
                      >
                        <span className="truncate max-w-[190px]">{src.title}</span>
                        <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                      </a>
                    ))}
                  </div>
                </div>
              )}

              {/* Workspace Write Operations Card */}
              {writeActions.length > 0 && (
                <div className="rounded-xl border border-indigo-200 dark:border-indigo-500/30 bg-white dark:bg-[#121521] p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                      <span>
                        Workspace Changes ({writeActions.length})
                      </span>
                    </span>
                    {unappliedCount > 1 && (
                      <button
                        type="button"
                        onClick={() => handleApplyAllWriteActions(msg)}
                        className="px-2 py-0.5 rounded-md bg-indigo-600 hover:bg-indigo-500 text-white text-[10px] font-semibold cursor-pointer"
                      >
                        Apply All ({unappliedCount})
                      </button>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    {writeActions.map((act) => {
                      const isApplied = (msg.appliedActionIds || []).includes(act.id);
                      return (
                        <div
                          key={act.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/70 dark:bg-black/25 px-2.5 py-1.5"
                        >
                          <div className="min-w-0">
                            <div className="text-[11px] font-medium text-slate-900 dark:text-slate-100 truncate">
                              {act.label}
                            </div>
                            <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                              {act.summary}
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={isApplied}
                            onClick={() => runSingleWriteAction(act, msg.id)}
                            className={`px-2.5 py-1 rounded-md text-[10.5px] font-semibold shrink-0 inline-flex items-center gap-1 transition-colors ${
                              isApplied
                                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-700/50 cursor-default'
                                : 'bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-500 text-white cursor-pointer'
                            }`}
                          >
                            {isApplied ? (
                              <>
                                <CheckCircle2 className="w-3 h-3" />
                                <span>Applied</span>
                              </>
                            ) : (
                              <>
                                <Play className="w-2.5 h-2.5" />
                                <span>Apply</span>
                              </>
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Quiet Message Footer Actions */}
              {msg.text && !isCurrentlyStreaming && !msg.isError && msg.id !== 'msg-welcome' && (
                <div className="pt-0.5 flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                  <div className="flex items-center gap-2">
                    {(onWorkspaceMutation || onApplyAction) && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            handleLegacyFooterAction(
                              'add_markdown',
                              { content: msg.text },
                              `insert-${msg.id}`
                            )
                          }
                          className="hover:text-indigo-600 dark:hover:text-indigo-300 flex items-center gap-1 cursor-pointer transition-colors"
                          title="Insert formatted blocks into current document"
                        >
                          {appliedActionKey === `insert-${msg.id}` ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                              <span className="text-emerald-600 dark:text-emerald-400 font-medium">Inserted</span>
                            </>
                          ) : (
                            <>
                              <PlusSquare className="w-3 h-3" />
                              <span>Insert</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            handleLegacyFooterAction(
                              'create_document',
                              { title: extractSuggestedTitle(msg.text), content: msg.text },
                              `newdoc-${msg.id}`
                            )
                          }
                          className="hover:text-emerald-600 dark:hover:text-emerald-300 flex items-center gap-1 cursor-pointer transition-colors"
                          title="Create a new note from this response"
                        >
                          {appliedActionKey === `newdoc-${msg.id}` ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                              <span className="text-emerald-600 dark:text-emerald-400 font-medium">Created</span>
                            </>
                          ) : (
                            <>
                              <FilePlus2 className="w-3 h-3" />
                              <span>New Note</span>
                            </>
                          )}
                        </button>
                      </>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleCopy(msg.text, msg.id)}
                    className="hover:text-slate-900 dark:hover:text-white flex items-center gap-1 cursor-pointer transition-colors"
                    title="Copy Markdown response"
                  >
                    {copiedId === msg.id ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                        <span className="text-emerald-600 dark:text-emerald-400 font-medium">Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          );
        })
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Live Tool Banner */}
      <AnimatePresence>
        {activeToolBanner && (
          <motion.div
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="mx-3 mb-1.5 px-2.5 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-500/30 text-[11px] text-indigo-700 dark:text-indigo-200 flex items-center gap-1.5 shrink-0"
          >
            <Loader2 className="w-3 h-3 animate-spin shrink-0" />
            <span className="truncate">{activeToolBanner}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Modern Unified Composer Dock (Fits 340px width cleanly) */}
      <div className="p-2.5 bg-white dark:bg-[#10121a] border-t border-slate-200 dark:border-white/[0.08] shrink-0 space-y-2">
        {/* Attachment Chips */}
        {attachments.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {attachments.map((att) => (
              <div
                key={att.id}
                className="flex items-center gap-1.5 bg-slate-100 dark:bg-white/[0.06] border border-slate-200 dark:border-white/[0.1] rounded-lg px-2 py-1 text-[10px] text-slate-700 dark:text-slate-200"
              >
                {att.previewUrl ? (
                  <img src={att.previewUrl} alt={att.name} className="w-4 h-4 rounded object-cover" />
                ) : (
                  <FileText className="w-3 h-3 text-indigo-600 dark:text-indigo-400" />
                )}
                <span className="max-w-[100px] truncate">{att.name}</span>
                <button
                  type="button"
                  onClick={() => setAttachments((prev) => prev.filter((a) => a.id !== att.id))}
                  className="text-slate-400 hover:text-rose-500 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        {attachmentNotice && (
          <div className="flex items-center gap-1.5 text-[11px] text-amber-700 dark:text-amber-300 px-1">
            <AlertCircle className="w-3 h-3 shrink-0" />
            <span>{attachmentNotice}</span>
          </div>
        )}

        <div
          className={`rounded-xl border border-slate-200 dark:border-white/[0.12] bg-slate-50/70 dark:bg-[#0b0d13] transition-colors overflow-hidden ${
            activeProvider
              ? 'focus-within:border-indigo-500 dark:focus-within:border-indigo-500'
              : 'opacity-65'
          }`}
        >
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onPaste={handlePaste}
            disabled={!activeProvider}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSendMessage();
              }
            }}
            placeholder={
              activeProvider
                ? `Message ${activeProvider.name}...`
                : 'Connect local Ollama or an AI API above to start chatting...'
            }
            rows={2}
            className="w-full bg-transparent px-3 pt-2.5 pb-1.5 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none resize-none max-h-28 custom-scrollbar disabled:cursor-not-allowed"
          />

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,application/pdf,text/plain,text/markdown"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) {
                handleFilesSelected(e.target.files);
                e.target.value = '';
              }
            }}
          />

          {/* Compact Single-Line Bottom Control Bar */}
          <div className="px-2 pb-2 pt-1 flex items-center justify-between gap-1">
            <div className="flex items-center gap-1 min-w-0">
              <button
                type="button"
                onClick={() =>
                  setContextScope((prev) =>
                    prev === 'workspace' ? 'document' : prev === 'document' ? 'none' : 'workspace'
                  )
                }
                className={`px-2 py-1 rounded-md text-[10.5px] font-medium flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                  contextScope === 'workspace'
                    ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-200'
                    : contextScope === 'document'
                    ? 'bg-slate-200/70 dark:bg-white/[0.08] text-slate-800 dark:text-slate-200'
                    : 'text-slate-400 dark:text-slate-500 hover:bg-slate-100 dark:hover:bg-white/[0.05]'
                }`}
                title="Cycle workspace context: Workspace -> Active Note -> Off"
              >
                <Layers className="w-3 h-3 shrink-0" />
                <span>
                  {contextScope === 'workspace'
                    ? 'Workspace'
                    : contextScope === 'document'
                    ? 'Note'
                    : 'Off'}
                </span>
              </button>

              {isBuiltinGemini && (
                <>
                  <button
                    type="button"
                    onClick={() => setUseWebSearch((v) => !v)}
                    className={`p-1.5 rounded-md text-[10.5px] font-medium flex items-center gap-1 cursor-pointer transition-colors shrink-0 ${
                      useWebSearch
                        ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300'
                        : 'text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.05]'
                    }`}
                    title="Web Search Grounding"
                  >
                    <Globe className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setDeepThinking((v) => !v)}
                    className={`p-1.5 rounded-md text-[10.5px] font-medium flex items-center gap-1 cursor-pointer transition-colors shrink-0 ${
                      deepThinking
                        ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                        : 'text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.05]'
                    }`}
                    title="Deep Thinking Reasoning"
                  >
                    <Brain className="w-3.5 h-3.5" />
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => {
                  if (!agentToolsEnabled) {
                    setAgentToolsEnabled(true);
                  } else {
                    setAutoApplyEdits((v) => !v);
                  }
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setAgentToolsEnabled((v) => !v);
                }}
                className={`px-1.5 py-1 rounded-md text-[10.5px] font-medium flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                  autoApplyEdits && agentToolsEnabled
                    ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                    : agentToolsEnabled
                    ? 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.05]'
                    : 'text-slate-400 dark:text-slate-600'
                }`}
                title={
                  autoApplyEdits
                    ? 'Auto-Edit ON: Workspace edits apply immediately with undo support (click to ask first)'
                    : 'Edit Review ON: Preview Apply cards before editing workspace (click to enable Auto-Edit)'
                }
              >
                <ShieldCheck className="w-3 h-3 shrink-0" />
                <span>{autoApplyEdits ? 'Auto-Edit' : 'Review'}</span>
              </button>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="p-1.5 rounded-md text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.05] cursor-pointer transition-colors"
                title="Attach image or PDF (max 4 MB)"
              >
                <Paperclip className="w-3.5 h-3.5" />
              </button>

              {isLoading ? (
                <button
                  type="button"
                  onClick={handleStopStreaming}
                  className="p-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white cursor-pointer shrink-0"
                  title="Stop generating"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleSendMessage()}
                  disabled={!input.trim() || !activeProvider}
                  className={`p-1.5 rounded-lg transition-colors shrink-0 ${
                    input.trim() && activeProvider
                      ? 'bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-500 text-white cursor-pointer'
                      : 'bg-slate-200 dark:bg-white/[0.08] text-slate-400 dark:text-slate-600 cursor-not-allowed'
                  }`}
                  title={activeProvider ? 'Send message (Enter)' : 'Connect a chatbot first'}
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      <ProviderSettingsModal
        isOpen={isProviderModalOpen}
        onClose={() => setIsProviderModalOpen(false)}
        providers={providers}
        activeProviderId={activeProvider?.id || ''}
        onSelectProvider={(id) => {
          setActiveProviderId(id);
          const selected = providers.find((p) => p.id === id);
          if (selected && messages.length === 0) {
            setMessages([
              createWelcomeMessage(
                currentDocument?.title || 'Active Note',
                allDocs.length,
                selected
              ),
            ]);
          }
        }}
        onSaveProvider={handleSaveProvider}
        onDeleteProvider={handleDeleteProvider}
      />
    </div>
  );
};
