import React, { useEffect, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence, MotionConfig } from 'motion/react';
import {
  X,
  Plus,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Trash2,
  Server,
  Cpu,
  Globe,
  Bot,
  Terminal,
  Sparkles,
  Flame,
  KeyRound,
  ShieldCheck,
  ChevronDown,
  ChevronRight,
  SlidersHorizontal,
} from 'lucide-react';
import {
  AiAuthType,
  AiProviderConfig,
  AiProviderKind,
  LocalOllamaModelInfo,
  PROVIDER_TEMPLATES,
  autoDetectLocalOllamaModels,
  isLoopbackUrl,
  testAndDiscoverProviderModels,
  warmupLocalOllamaModel,
} from '../utils/aiProviders';

interface ProviderSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  providers: AiProviderConfig[];
  activeProviderId: string;
  onSelectProvider: (id: string) => void;
  onSaveProvider: (provider: AiProviderConfig) => void;
  onDeleteProvider: (id: string) => void;
}

const QUICK_REMOTE_PRESETS = [
  { label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', authType: 'api-key' as AiAuthType },
  { label: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', model: 'anthropic/claude-3.7-sonnet', authType: 'api-key' as AiAuthType },
  { label: 'Groq', baseUrl: 'https://api.groq.com/openai/v1', model: 'llama-3.3-70b-versatile', authType: 'api-key' as AiAuthType },
  { label: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat', authType: 'api-key' as AiAuthType },
  { label: 'Together', baseUrl: 'https://api.together.xyz/v1', model: 'meta-llama/Llama-3.3-70B-Instruct-Turbo', authType: 'api-key' as AiAuthType },
];

const AUTH_PROTOCOL_OPTIONS: Array<{ id: AiAuthType; label: string; hint: string }> = [
  { id: 'api-key', label: 'API Key / Bearer', hint: 'Standard Authorization: Bearer or x-api-key' },
  { id: 'oauth2-client-credentials', label: 'OAuth 2.0 Client Secret', hint: 'Client ID + Client Secret → Token Endpoint' },
  { id: 'custom-header', label: 'Custom Auth Header', hint: 'e.g. api-key, X-API-Key, X-Auth-Token' },
  { id: 'none', label: 'No Auth', hint: 'Open / local server without auth' },
];

function formatModelSize(bytes?: number): string | null {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return null;
  const gb = bytes / (1024 ** 3);
  if (gb >= 1) return `${gb.toFixed(1)} GB`;
  const mb = bytes / (1024 ** 2);
  return `${Math.round(mb)} MB`;
}

export const ProviderSettingsModal: React.FC<ProviderSettingsModalProps> = ({
  isOpen,
  onClose,
  providers,
  activeProviderId,
  onSelectProvider,
  onSaveProvider,
  onDeleteProvider,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('Ollama Local');
  const [kind, setKind] = useState<AiProviderKind>('ollama');
  const [baseUrl, setBaseUrl] = useState('http://localhost:11434');
  const [model, setModel] = useState('llama3.2');

  // Standard API auth protocol state
  const [authType, setAuthType] = useState<AiAuthType>('none');
  const [accessToken, setAccessToken] = useState('');
  const [authHeaderName, setAuthHeaderName] = useState('X-API-Key');
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [tokenUrl, setTokenUrl] = useState('');
  const [oauthScope, setOauthScope] = useState('');
  const [organizationId, setOrganizationId] = useState('');
  const [apiVersion, setApiVersion] = useState('');
  const [customHeadersJson, setCustomHeadersJson] = useState('');
  const [customPromptField, setCustomPromptField] = useState('prompt');
  const [customResponsePath, setCustomResponsePath] = useState('');
  const [useServerProxy, setUseServerProxy] = useState(false);

  // Collapsible advanced sections
  const [showOllamaHostOverride, setShowOllamaHostOverride] = useState(false);
  const [showAdvancedHeaders, setShowAdvancedHeaders] = useState(false);

  // Local Ollama auto-detection & warmup state
  const [ollamaScanning, setOllamaScanning] = useState(false);
  const [ollamaDetectedBase, setOllamaDetectedBase] = useState('http://localhost:11434');
  const [ollamaModels, setOllamaModels] = useState<LocalOllamaModelInfo[]>([]);
  const [ollamaStatusMsg, setOllamaStatusMsg] = useState<string | null>(null);
  const [ollamaConnected, setOllamaConnected] = useState(false);
  const [firingModelName, setFiringModelName] = useState<string | null>(null);

  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string; models: string[] } | null>(null);

  const scanLocalOllama = useCallback(async (overrideUrl?: string) => {
    setOllamaScanning(true);
    setOllamaStatusMsg(null);
    try {
      const res = await autoDetectLocalOllamaModels(overrideUrl);
      setOllamaConnected(res.ok);
      setOllamaDetectedBase(res.baseUrl);
      setOllamaModels(res.models);
      setOllamaStatusMsg(res.message);
      if (res.ok) {
        setBaseUrl(res.baseUrl);
        if (res.models.length > 0) {
          setModel((prev) =>
            res.models.some((m) => m.name === prev) ? prev : res.models[0].name
          );
        }
      }
    } finally {
      setOllamaScanning(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen && kind === 'ollama') {
      void scanLocalOllama(showOllamaHostOverride ? baseUrl : undefined);
    }
  }, [isOpen, kind, scanLocalOllama, showOllamaHostOverride]);

  const loadTemplate = (templateKind: AiProviderKind) => {
    const tpl = PROVIDER_TEMPLATES.find((t) => t.kind === templateKind);
    if (!tpl) return;
    setEditingId(null);
    setKind(tpl.kind);
    setName(tpl.defaultName);
    setBaseUrl(tpl.defaultBaseUrl);
    setModel(tpl.defaultModel);
    setUseServerProxy(tpl.useServerProxy);
    setAuthType(tpl.kind === 'ollama' || tpl.kind === 'local-openai' ? 'none' : 'api-key');
    setAccessToken('');
    setAuthHeaderName('X-API-Key');
    setClientId('');
    setClientSecret('');
    setTokenUrl('');
    setOauthScope('');
    setOrganizationId('');
    setApiVersion(tpl.kind === 'anthropic' ? '2023-06-01' : '');
    setCustomHeadersJson('');
    setShowOllamaHostOverride(false);
    setShowAdvancedHeaders(false);
    setTestResult(null);
  };

  const handleEditExisting = (p: AiProviderConfig) => {
    if (p.isBuiltIn) return;
    setEditingId(p.id);
    setKind(p.kind);
    setName(p.name);
    setBaseUrl(p.baseUrl);
    setModel(p.model);
    setAuthType(p.authType || (p.kind === 'ollama' || p.kind === 'local-openai' ? 'none' : 'api-key'));
    setAccessToken(p.apiKey || '');
    setAuthHeaderName(p.authHeaderName || 'X-API-Key');
    setClientId(p.clientId || '');
    setClientSecret(p.clientSecret || '');
    setTokenUrl(p.tokenUrl || '');
    setOauthScope(p.oauthScope || '');
    setOrganizationId(p.organizationId || '');
    setApiVersion(p.apiVersion || '');
    setCustomHeadersJson(p.customHeadersJson || '');
    setCustomPromptField(p.customPromptField || 'prompt');
    setCustomResponsePath(p.customResponsePath || '');
    setUseServerProxy(Boolean(p.useServerProxy));
    setShowOllamaHostOverride(p.kind === 'ollama' && !isLoopbackUrl(p.baseUrl));
    setShowAdvancedHeaders(Boolean(p.customHeadersJson || p.organizationId || p.apiVersion));
    setTestResult(null);
  };

  const buildDraftConfig = (overrides?: Partial<AiProviderConfig>): AiProviderConfig => {
    const effectiveBase =
      overrides?.baseUrl ??
      (kind === 'ollama' && !showOllamaHostOverride
        ? ollamaDetectedBase || 'http://localhost:11434'
        : baseUrl.trim() || (kind === 'ollama' ? 'http://localhost:11434' : ''));

    const effectiveAuthType: AiAuthType =
      overrides?.authType ?? (kind === 'ollama' && isLoopbackUrl(effectiveBase) ? 'none' : authType);

    return {
      id: overrides?.id ?? (editingId || `prov-${Date.now()}`),
      name: (overrides?.name ?? name).trim() || 'Custom Model',
      kind,
      baseUrl: effectiveBase,
      model: (overrides?.model ?? model).trim() || 'default',
      authType: effectiveAuthType,
      apiKey:
        effectiveAuthType === 'api-key' || effectiveAuthType === 'custom-header'
          ? accessToken.trim() || undefined
          : undefined,
      authHeaderName:
        effectiveAuthType === 'custom-header'
          ? authHeaderName.trim() || 'X-API-Key'
          : undefined,
      clientId:
        effectiveAuthType === 'oauth2-client-credentials'
          ? clientId.trim() || undefined
          : undefined,
      clientSecret:
        effectiveAuthType === 'oauth2-client-credentials'
          ? clientSecret.trim() || undefined
          : undefined,
      tokenUrl:
        effectiveAuthType === 'oauth2-client-credentials'
          ? tokenUrl.trim() || undefined
          : undefined,
      oauthScope:
        effectiveAuthType === 'oauth2-client-credentials'
          ? oauthScope.trim() || undefined
          : undefined,
      organizationId: organizationId.trim() || undefined,
      apiVersion: apiVersion.trim() || undefined,
      customHeadersJson: customHeadersJson.trim() || undefined,
      customPromptField: kind === 'custom-webhook' ? customPromptField.trim() || 'prompt' : undefined,
      customResponsePath: kind === 'custom-webhook' ? customResponsePath.trim() || undefined : undefined,
      useServerProxy:
        effectiveAuthType === 'oauth2-client-credentials'
          ? true
          : isLoopbackUrl(effectiveBase)
            ? false
            : useServerProxy,
    };
  };

  const handleFireUpOllamaModel = async (targetModel: string) => {
    setFiringModelName(targetModel);
    setTestResult(null);
    const activeBase = showOllamaHostOverride && baseUrl.trim() ? baseUrl.trim() : ollamaDetectedBase;
    try {
      const warmup = await warmupLocalOllamaModel(targetModel, activeBase);
      const existingOllama = providers.find(
        (p) => p.kind === 'ollama' && p.model === targetModel
      );
      const savedConfig = buildDraftConfig({
        id: existingOllama?.id || `prov-ollama-${targetModel.replace(/[^a-zA-Z0-9_-]/g, '_')}`,
        name: `Ollama · ${targetModel}`,
        model: targetModel,
        baseUrl: warmup.baseUrl || activeBase,
        authType: 'none',
      });
      onSaveProvider(savedConfig);
      onSelectProvider(savedConfig.id);
      setEditingId(savedConfig.id);
      setName(savedConfig.name);
      setModel(targetModel);
      setBaseUrl(savedConfig.baseUrl);
      setOllamaModels((prev) =>
        prev.map((m) => (m.name === targetModel ? { ...m, running: warmup.ok || m.running } : m))
      );
      setTestResult({
        ok: warmup.ok,
        message: warmup.ok
          ? `${warmup.message} Saved & activated as your active AI model.`
          : `${warmup.message} Saved "${targetModel}" so you can use it once Ollama responds.`,
        models: ollamaModels.map((m) => m.name),
      });
    } finally {
      setFiringModelName(null);
    }
  };

  const handleTestConnection = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const draft = buildDraftConfig();
      const res = await testAndDiscoverProviderModels(draft);
      setTestResult(res);
      if (res.ok && res.models.length > 0 && !res.models.includes(model)) {
        setModel(res.models[0]);
      }
    } finally {
      setTesting(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const config = buildDraftConfig();
    onSaveProvider(config);
    onSelectProvider(config.id);
    setEditingId(config.id);
    setTestResult({
      ok: true,
      message: `Saved & activated "${config.name}" (${config.model}).`,
      models: testResult?.models || [],
    });
  };

  const providerIcon = (k: AiProviderKind) => {
    if (k === 'gemini-builtin') return Sparkles;
    if (k === 'ollama' || k === 'local-openai') return Cpu;
    if (k === 'custom-webhook') return Bot;
    return Globe;
  };

  const modalContent = (
    <MotionConfig reducedMotion="user">
      <AnimatePresence>
        {isOpen && (
          <motion.div
            key="provider-modal-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onClose}
            className="fixed inset-0 z-[9990] bg-slate-950/60 dark:bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <motion.div
              key="provider-modal-dialog"
              initial={{ opacity: 0, scale: 0.97, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 8 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-4xl max-h-[88vh] flex flex-col rounded-2xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0e1017] text-slate-900 dark:text-slate-100 shadow-2xl overflow-hidden"
            >
              {/* Header */}
              <div className="px-5 py-4 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-4 shrink-0 bg-white dark:bg-[#0e1017]">
                <div>
                  <h2 className="text-base font-semibold tracking-tight text-slate-950 dark:text-white">
                    Model &amp; API Integrations
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Auto-detect and fire up installed local Ollama models with zero endpoint setup, or connect standard remote APIs with API Key, OAuth 2.0 Client Credentials, or Custom Headers.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close model integrations"
                  className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto grid grid-cols-1 md:grid-cols-12 min-h-0">
                {/* Left Column: Configured Providers */}
                <div className="md:col-span-4 border-b md:border-b-0 md:border-r border-slate-200 dark:border-white/[0.08] p-4 space-y-4 bg-slate-50/80 dark:bg-[#0b0d13]">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Configured Connections
                    </span>
                    <button
                      type="button"
                      onClick={() => loadTemplate('ollama')}
                      className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add new
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    {providers.length === 0 && (
                      <div className="rounded-xl border border-dashed border-slate-300 dark:border-white/[0.12] bg-white/70 dark:bg-[#11141d]/60 px-3 py-3 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                        No chatbot connected yet. Pick a detected local Ollama model or configure an API on the right.
                      </div>
                    )}
                    {providers.map((p) => {
                      const Icon = providerIcon(p.kind);
                      const isActive = p.id === activeProviderId;
                      return (
                        <div
                          key={p.id}
                          className={`group rounded-xl border px-3 py-2.5 transition-colors flex items-center justify-between gap-2 ${
                            isActive
                              ? 'border-indigo-500/70 bg-indigo-50/90 dark:bg-indigo-950/35'
                              : 'border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#11141d] hover:border-slate-300 dark:hover:border-white/[0.16]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              onSelectProvider(p.id);
                              if (!p.isBuiltIn) handleEditExisting(p);
                            }}
                            className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                          >
                            <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-500 dark:text-slate-400'}`} />
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                                {p.name}
                              </div>
                              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                                {p.model}
                              </div>
                            </div>
                          </button>

                          <div className="flex items-center gap-1 shrink-0">
                            {isActive && (
                              <span className="text-[11px] font-medium text-indigo-600 dark:text-indigo-300 pr-1">
                                Active
                              </span>
                            )}
                            {!p.isBuiltIn && (
                              <button
                                type="button"
                                onClick={() => onDeleteProvider(p.id)}
                                title="Remove integration"
                                className="p-1 rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Quick-Add Templates */}
                  <div className="pt-2 border-t border-slate-200 dark:border-white/[0.08] space-y-2">
                    <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Connect Provider
                    </div>
                    <div className="space-y-1">
                      {PROVIDER_TEMPLATES.map((tpl) => (
                        <button
                          key={tpl.kind}
                          type="button"
                          onClick={() => loadTemplate(tpl.kind)}
                          className={`w-full text-left px-2.5 py-2 rounded-lg text-xs transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                            kind === tpl.kind && !editingId
                              ? 'bg-slate-200/80 dark:bg-white/[0.08] text-slate-950 dark:text-white font-medium'
                              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/50 dark:hover:bg-white/[0.04]'
                          }`}
                        >
                          <span className="truncate">{tpl.label}</span>
                          <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 shrink-0">
                            {tpl.kind === 'ollama' ? 'Auto' : tpl.kind === 'local-openai' ? 'Local' : 'API'}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Right Column: Configuration Form */}
                <form onSubmit={handleSubmit} className="md:col-span-8 p-5 space-y-4 overflow-y-auto bg-white dark:bg-[#0e1017]">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-950 dark:text-white">
                      {kind === 'ollama'
                        ? 'Local Ollama — Auto-Detected Models'
                        : editingId
                          ? 'Edit API Integration'
                          : 'Configure API Endpoint & Protocol'}
                    </h3>
                    <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-100 dark:bg-white/[0.06] text-slate-600 dark:text-slate-300">
                      {kind}
                    </span>
                  </div>

                  {/* ==================== LOCAL OLLAMA ZERO-ENDPOINT PANEL ==================== */}
                  {kind === 'ollama' ? (
                    <div className="space-y-4">
                      <div className="rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/80 dark:bg-[#111520] p-3.5 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span
                              className={`w-2 h-2 rounded-full ${
                                ollamaScanning
                                  ? 'bg-amber-400 animate-pulse'
                                  : ollamaConnected
                                    ? 'bg-emerald-500'
                                    : 'bg-slate-400'
                              }`}
                            />
                            <span className="text-xs font-semibold text-slate-900 dark:text-white">
                              {ollamaScanning
                                ? 'Scanning local Ollama installation...'
                                : ollamaConnected
                                  ? `Local Ollama Ready (${ollamaModels.length} model${ollamaModels.length === 1 ? '' : 's'})`
                                  : 'Local Ollama Not Detected'}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => void scanLocalOllama(showOllamaHostOverride ? baseUrl : undefined)}
                            disabled={ollamaScanning}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-white/[0.05] hover:bg-slate-100 dark:hover:bg-white/[0.1] text-[11px] font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <RefreshCw className={`w-3 h-3 ${ollamaScanning ? 'animate-spin' : ''}`} />
                            <span>{ollamaScanning ? 'Scanning...' : 'Rescan Local Models'}</span>
                          </button>
                        </div>

                        {ollamaStatusMsg && (
                          <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                            {ollamaStatusMsg}
                          </p>
                        )}

                        {ollamaModels.length > 0 ? (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-52 overflow-y-auto pr-0.5">
                            {ollamaModels.map((m) => {
                              const sizeLabel = formatModelSize(m.size);
                              const isFiring = firingModelName === m.name;
                              const isSelected = model === m.name;
                              return (
                                <div
                                  key={m.name}
                                  className={`rounded-xl border p-2.5 flex items-center justify-between gap-2 transition-colors ${
                                    isSelected
                                      ? 'border-indigo-400 dark:border-indigo-500/60 bg-indigo-50/70 dark:bg-indigo-950/30'
                                      : 'border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0b0e16]'
                                  }`}
                                >
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5">
                                      <span className="text-xs font-mono font-semibold text-slate-900 dark:text-white truncate">
                                        {m.name}
                                      </span>
                                      {m.running && (
                                        <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 shrink-0">
                                          Loaded
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                                      {[m.parameterSize, m.quantization, sizeLabel].filter(Boolean).join(' · ') || 'Local model'}
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    disabled={Boolean(firingModelName)}
                                    onClick={() => void handleFireUpOllamaModel(m.name)}
                                    className="px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-500 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-50"
                                  >
                                    <Flame className={`w-3 h-3 ${isFiring ? 'animate-pulse text-amber-300' : ''}`} />
                                    <span>{isFiring ? 'Loading...' : 'Fire Up'}</span>
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          !ollamaScanning && (
                            <div className="rounded-lg border border-dashed border-slate-300 dark:border-white/[0.12] bg-white dark:bg-[#0a0c12] p-3 text-[11px] text-slate-600 dark:text-slate-300 space-y-1.5">
                              <div className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
                                <Terminal className="w-3.5 h-3.5 text-indigo-500" />
                                <span>Have Ollama installed?</span>
                              </div>
                              <p>
                                Start Ollama locally and click <strong>Rescan Local Models</strong>. If your browser blocks cross-origin requests from a hosted URL, run:
                              </p>
                              <code className="block font-mono px-2 py-1 rounded bg-slate-100 dark:bg-black/60 text-slate-900 dark:text-slate-100">
                                OLLAMA_ORIGINS=&quot;*&quot; ollama serve
                              </code>
                            </div>
                          )
                        )}
                      </div>

                      {/* Manual fallback name + model tag (still zero-endpoint by default) */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                            Display Name
                          </label>
                          <input
                            type="text"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            required
                            placeholder="Ollama Local"
                            className="w-full rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#090b10] px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                            Model Tag
                          </label>
                          <input
                            type="text"
                            value={model}
                            onChange={(e) => setModel(e.target.value)}
                            required
                            placeholder="e.g. llama3.2, qwen2.5-coder"
                            className="w-full rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#090b10] px-3 py-2 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                          />
                        </div>
                      </div>

                      {/* Optional collapsed Host Override — hidden by default so local users never need endpoints */}
                      <div className="pt-1">
                        <button
                          type="button"
                          onClick={() => setShowOllamaHostOverride((v) => !v)}
                          className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                        >
                          {showOllamaHostOverride ? (
                            <ChevronDown className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5" />
                          )}
                          <span>Advanced: Custom Ollama Host Override (only for remote LAN/tunnel servers)</span>
                        </button>

                        {showOllamaHostOverride && (
                          <div className="mt-2 flex items-center gap-2">
                            <input
                              type="url"
                              value={baseUrl}
                              onChange={(e) => setBaseUrl(e.target.value)}
                              placeholder="http://localhost:11434"
                              className="flex-1 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#090b10] px-3 py-2 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                            />
                            <button
                              type="button"
                              onClick={handleTestConnection}
                              disabled={testing}
                              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-white/[0.04] hover:bg-slate-100 dark:hover:bg-white/[0.08] text-xs font-medium text-slate-800 dark:text-slate-100 cursor-pointer whitespace-nowrap"
                            >
                              {testing ? 'Checking...' : 'Check Host'}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    /* ==================== STANDARD API PROTOCOL CONTROLS ==================== */
                    <div className="space-y-4">
                      {kind === 'openai-compatible' && (
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span className="text-slate-500 dark:text-slate-400 mr-1">Quick preset:</span>
                          {QUICK_REMOTE_PRESETS.map((preset) => (
                            <button
                              key={preset.label}
                              type="button"
                              onClick={() => {
                                setName(preset.label);
                                setBaseUrl(preset.baseUrl);
                                setModel(preset.model);
                                setAuthType(preset.authType);
                                setUseServerProxy(true);
                              }}
                              className="px-2 py-1 rounded-md border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-white/[0.04] hover:bg-slate-100 dark:hover:bg-white/[0.08] text-slate-700 dark:text-slate-200 cursor-pointer transition-colors"
                            >
                              {preset.label}
                            </button>
                          ))}
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                            Display Name
                          </label>
                          <input
                            type="text"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            required
                            placeholder="e.g. Enterprise OpenAI Gateway"
                            className="w-full rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#090b10] px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                            Model ID
                          </label>
                          {testResult?.models && testResult.models.length > 0 ? (
                            <select
                              value={model}
                              onChange={(e) => setModel(e.target.value)}
                              className="w-full rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#090b10] px-3 py-2 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                            >
                              {testResult.models.map((m) => (
                                <option key={m} value={m}>
                                  {m}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <input
                              type="text"
                              value={model}
                              onChange={(e) => setModel(e.target.value)}
                              required
                              placeholder="e.g. gpt-4o-mini, claude-3-7-sonnet-latest"
                              className="w-full rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#090b10] px-3 py-2 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                            />
                          )}
                        </div>
                      </div>

                      {/* Endpoint URL */}
                      <div className="space-y-1">
                        <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                          API Endpoint / Base URL
                        </label>
                        <div className="flex items-center gap-2">
                          <input
                            type="url"
                            value={baseUrl}
                            onChange={(e) => setBaseUrl(e.target.value)}
                            required
                            placeholder="https://api.openai.com/v1"
                            className="flex-1 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#090b10] px-3 py-2 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                          />
                          <button
                            type="button"
                            onClick={handleTestConnection}
                            disabled={testing || !baseUrl.trim()}
                            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-white/[0.04] hover:bg-slate-100 dark:hover:bg-white/[0.08] text-xs font-medium text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
                          >
                            <RefreshCw className={`w-3.5 h-3.5 ${testing ? 'animate-spin' : ''}`} />
                            <span>{testing ? 'Testing...' : 'Test & Fetch Models'}</span>
                          </button>
                        </div>
                      </div>

                      {/* Standard Auth Protocol Selector */}
                      <div className="rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/70 dark:bg-[#111520] p-3.5 space-y-3">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100">
                          <KeyRound className="w-3.5 h-3.5 text-indigo-500" />
                          <span>Authentication Protocol</span>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                          {AUTH_PROTOCOL_OPTIONS.map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => {
                                setAuthType(opt.id);
                                if (opt.id === 'oauth2-client-credentials') setUseServerProxy(true);
                              }}
                              title={opt.hint}
                              className={`px-2.5 py-2 rounded-lg text-[11px] font-medium border text-left transition-colors cursor-pointer ${
                                authType === opt.id
                                  ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-200'
                                  : 'border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0b0e16] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>

                        {authType === 'api-key' && (
                          <div className="space-y-1">
                            <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                              {kind === 'anthropic' ? 'API Key (x-api-key)' : 'API Key / Bearer Token'}
                            </label>
                            <input
                              type="password"
                              value={accessToken}
                              onChange={(e) => setAccessToken(e.target.value)}
                              autoComplete="off"
                              placeholder={kind === 'anthropic' ? 'sk-ant-...' : 'sk-... or bearer token'}
                              className="w-full rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#090b10] px-3 py-2 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                            />
                          </div>
                        )}

                        {authType === 'oauth2-client-credentials' && (
                          <div className="space-y-2.5">
                            <div className="space-y-1">
                              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                                OAuth 2.0 Token Endpoint URL (HTTPS)
                              </label>
                              <input
                                type="url"
                                value={tokenUrl}
                                onChange={(e) => setTokenUrl(e.target.value)}
                                required
                                placeholder="https://auth.example.com/oauth/token"
                                className="w-full rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#090b10] px-3 py-2 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                              />
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              <div className="space-y-1">
                                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                                  Client ID
                                </label>
                                <input
                                  type="text"
                                  value={clientId}
                                  onChange={(e) => setClientId(e.target.value)}
                                  required
                                  autoComplete="off"
                                  placeholder="client_id"
                                  className="w-full rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#090b10] px-3 py-2 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                                />
                              </div>
                              <div className="space-y-1">
                                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                                  Client Secret
                                </label>
                                <input
                                  type="password"
                                  value={clientSecret}
                                  onChange={(e) => setClientSecret(e.target.value)}
                                  required
                                  autoComplete="off"
                                  placeholder="client_secret"
                                  className="w-full rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#090b10] px-3 py-2 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                                />
                              </div>
                            </div>
                            <div className="space-y-1">
                              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                                Scope <span className="text-slate-400 font-normal">(optional)</span>
                              </label>
                              <input
                                type="text"
                                value={oauthScope}
                                onChange={(e) => setOauthScope(e.target.value)}
                                placeholder="e.g. api.read models.invoke"
                                className="w-full rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#090b10] px-3 py-2 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                              />
                            </div>
                            <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                              <span>Token exchange runs via JottingLabs server proxy over HTTPS using standard client_credentials grant.</span>
                            </div>
                          </div>
                        )}

                        {authType === 'custom-header' && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div className="space-y-1">
                              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                                Header Name
                              </label>
                              <input
                                type="text"
                                value={authHeaderName}
                                onChange={(e) => setAuthHeaderName(e.target.value)}
                                required
                                placeholder="X-API-Key or api-key"
                                className="w-full rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#090b10] px-3 py-2 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                              />
                            </div>
                            <div className="space-y-1">
                              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                                Header Secret / Key Value
                              </label>
                              <input
                                type="password"
                                value={accessToken}
                                onChange={(e) => setAccessToken(e.target.value)}
                                required
                                autoComplete="off"
                                placeholder="Secret value"
                                className="w-full rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#090b10] px-3 py-2 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                              />
                            </div>
                          </div>
                        )}

                        {authType === 'none' && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            No authentication header will be attached. Ideal for local servers like LM Studio, vLLM, or llama.cpp.
                          </p>
                        )}
                      </div>

                      {kind === 'custom-webhook' && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="space-y-1">
                            <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                              JSON Prompt Field
                            </label>
                            <input
                              type="text"
                              value={customPromptField}
                              onChange={(e) => setCustomPromptField(e.target.value)}
                              placeholder="prompt"
                              className="w-full rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#090b10] px-3 py-2 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                              JSON Response Path <span className="text-slate-400 font-normal">(optional)</span>
                            </label>
                            <input
                              type="text"
                              value={customResponsePath}
                              onChange={(e) => setCustomResponsePath(e.target.value)}
                              placeholder="e.g. data.reply or answer"
                              className="w-full rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#090b10] px-3 py-2 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                            />
                          </div>
                        </div>
                      )}

                      {/* Collapsible Advanced Protocol Headers (Org ID, API Version, Custom Headers JSON) */}
                      <div>
                        <button
                          type="button"
                          onClick={() => setShowAdvancedHeaders((v) => !v)}
                          className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer"
                        >
                          <SlidersHorizontal className="w-3.5 h-3.5" />
                          <span>Advanced API Protocol Headers (Org ID, Version, Custom JSON)</span>
                          {showAdvancedHeaders ? (
                            <ChevronDown className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5" />
                          )}
                        </button>

                        {showAdvancedHeaders && (
                          <div className="mt-2.5 space-y-2.5 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#0b0e16] p-3">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              <div className="space-y-1">
                                <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300">
                                  Organization / Tenant ID
                                </label>
                                <input
                                  type="text"
                                  value={organizationId}
                                  onChange={(e) => setOrganizationId(e.target.value)}
                                  placeholder="org-..."
                                  className="w-full rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#090b10] px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                                />
                              </div>
                              <div className="space-y-1">
                                <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300">
                                  API Version Header
                                </label>
                                <input
                                  type="text"
                                  value={apiVersion}
                                  onChange={(e) => setApiVersion(e.target.value)}
                                  placeholder={kind === 'anthropic' ? '2023-06-01' : '2024-10-01'}
                                  className="w-full rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#090b10] px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                                />
                              </div>
                            </div>
                            <div className="space-y-1">
                              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300">
                                Extra Custom Headers (JSON)
                              </label>
                              <textarea
                                rows={2}
                                value={customHeadersJson}
                                onChange={(e) => setCustomHeadersJson(e.target.value)}
                                placeholder='{"HTTP-Referer": "https://jottinglabs.com", "X-Title": "JottingLabs"}'
                                className="w-full rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#090b10] px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                              />
                            </div>
                          </div>
                        )}
                      </div>

                      {!isLoopbackUrl(baseUrl) && authType !== 'oauth2-client-credentials' && (
                        <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={useServerProxy}
                            onChange={(e) => setUseServerProxy(e.target.checked)}
                            className="rounded border-slate-300 dark:border-slate-700 text-indigo-600 focus:ring-indigo-500"
                          />
                          <span>Route remote HTTPS requests through JottingLabs server proxy (avoids browser CORS errors)</span>
                        </label>
                      )}
                    </div>
                  )}

                  {testResult && (
                    <div
                      className={`rounded-xl border px-3 py-2.5 text-xs flex items-start gap-2 ${
                        testResult.ok
                          ? 'border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-950/25 text-emerald-800 dark:text-emerald-200'
                          : 'border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-950/25 text-rose-800 dark:text-rose-200'
                      }`}
                    >
                      {testResult.ok ? (
                        <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                      )}
                      <span>{testResult.message}</span>
                    </div>
                  )}

                  <div className="pt-2 border-t border-slate-200 dark:border-white/[0.08] flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={onClose}
                      className="px-4 py-2 rounded-lg border border-slate-200 dark:border-white/[0.1] text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
                    >
                      Close
                    </button>
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Server className="w-3.5 h-3.5" />
                      <span>Save &amp; Use Model</span>
                    </button>
                  </div>
                </form>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </MotionConfig>
  );

  if (typeof document === 'undefined') return null;
  return createPortal(modalContent, document.body);
};
