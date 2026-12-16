import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Check,
  Command,
  Copy,
  CornerDownLeft,
  FilePlus2,
  Mic,
  MicOff,
  Pause,
  Play,
  SlidersHorizontal,
  Trash2,
  Volume1,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { JotDocument, Workspace } from '../types';
import {
  FinalSpeechSegment,
  SPEECH_LANGUAGES,
  VoiceTonalityLabel,
  useRealtimeLocalVoice,
} from '../hooks/useRealtimeLocalVoice';
import {
  VoiceFeedbackStyle,
  WorkspaceVoiceCommand,
  parseWorkspaceVoiceCommand,
  playVoiceStudioChime,
  speakVoiceConfirmation,
} from '../lib/workspaceVoiceCommands';
import {
  KineticStreamingWords,
  LiveVoiceWaveform,
} from './LiquidVoiceVisuals';

const FEEDBACK_STYLE_STORAGE_KEY = 'jottinglabs.voiceFeedbackStyle.v1';

interface QuickVoiceCaptureBarProps {
  isOpen: boolean;
  autoStart?: boolean;
  hasActiveDocument: boolean;
  activeDocumentId?: string | null;
  activeDocumentTitle?: string;
  documents: JotDocument[];
  workspaces: Workspace[];
  onClose: () => void;
  onExecuteWorkspaceCommand?: (command: WorkspaceVoiceCommand) => string | void;
  onStreamDirectSegment?: (segment: FinalSpeechSegment) => void;
  onInsertTranscript: (transcript: string) => void;
  onCreateNoteFromTranscript: (transcript: string) => void;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function getTonalityAccent(label: VoiceTonalityLabel): {
  primary: string;
  secondary: string;
  textClass: string;
} {
  switch (label) {
    case 'Calm':
      return {
        primary: '#0ea5e9',
        secondary: '#6366f1',
        textClass: 'text-sky-600 dark:text-sky-400',
      };
    case 'Clear':
      return {
        primary: '#6366f1',
        secondary: '#10b981',
        textClass: 'text-indigo-600 dark:text-indigo-300',
      };
    case 'Expressive':
      return {
        primary: '#8b5cf6',
        secondary: '#ec4899',
        textClass: 'text-violet-600 dark:text-violet-300',
      };
    case 'Soft':
      return {
        primary: '#64748b',
        secondary: '#818cf8',
        textClass: 'text-slate-500 dark:text-slate-400',
      };
    default:
      return {
        primary: '#6366f1',
        secondary: '#a855f7',
        textClass: 'text-slate-500 dark:text-neutral-400',
      };
  }
}

function loadSavedFeedbackStyle(): VoiceFeedbackStyle {
  if (typeof window === 'undefined') return 'chimes';
  try {
    const raw = window.localStorage.getItem(FEEDBACK_STYLE_STORAGE_KEY);
    if (raw === 'chimes' || raw === 'spoken' || raw === 'silent') return raw;
  } catch {
    // ignore storage errors
  }
  return 'chimes';
}

export const QuickVoiceCaptureBar: React.FC<QuickVoiceCaptureBarProps> = ({
  isOpen,
  autoStart = true,
  hasActiveDocument,
  activeDocumentId,
  activeDocumentTitle,
  documents,
  workspaces,
  onClose,
  onExecuteWorkspaceCommand,
  onStreamDirectSegment,
  onInsertTranscript,
  onCreateNoteFromTranscript,
}) => {
  const [streamDirectly, setStreamDirectly] = useState<boolean>(false);
  const [workspaceControlEnabled, setWorkspaceControlEnabled] = useState<boolean>(true);
  const [feedbackStyle, setFeedbackStyle] = useState<VoiceFeedbackStyle>(loadSavedFeedbackStyle);
  const [showCommandsGuide, setShowCommandsGuide] = useState<boolean>(false);
  const [showOptions, setShowOptions] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);
  const [insertedNotice, setInsertedNotice] = useState<string | null>(null);
  const [lastCommandBanner, setLastCommandBanner] = useState<string | null>(null);
  const [commandPulseKey, setCommandPulseKey] = useState<number>(0);

  const transcriptViewportRef = useRef<HTMLDivElement | null>(null);
  const commandBannerTimeoutRef = useRef<number | null>(null);

  const streamDirectlyRef = useRef<boolean>(streamDirectly);
  streamDirectlyRef.current = streamDirectly;
  const workspaceControlRef = useRef<boolean>(workspaceControlEnabled);
  workspaceControlRef.current = workspaceControlEnabled;
  const feedbackStyleRef = useRef<VoiceFeedbackStyle>(feedbackStyle);
  feedbackStyleRef.current = feedbackStyle;
  const hasActiveDocRef = useRef<boolean>(hasActiveDocument);
  hasActiveDocRef.current = hasActiveDocument;
  const documentsRef = useRef<JotDocument[]>(documents);
  documentsRef.current = documents;
  const workspacesRef = useRef<Workspace[]>(workspaces);
  workspacesRef.current = workspaces;
  const activeDocIdRef = useRef<string | null | undefined>(activeDocumentId);
  activeDocIdRef.current = activeDocumentId;
  const onExecuteCommandRef = useRef(onExecuteWorkspaceCommand);
  onExecuteCommandRef.current = onExecuteWorkspaceCommand;
  const onStreamDirectRef = useRef(onStreamDirectSegment);
  onStreamDirectRef.current = onStreamDirectSegment;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const voiceApiRef = useRef<{
    pause: () => void;
    stop: () => void;
  }>({
    pause: () => undefined,
    stop: () => undefined,
  });

  const flashCommandFeedback = useCallback((label: string, spoken: string) => {
    setLastCommandBanner(label);
    setCommandPulseKey((k) => k + 1);
    if (commandBannerTimeoutRef.current !== null) {
      window.clearTimeout(commandBannerTimeoutRef.current);
    }
    commandBannerTimeoutRef.current = window.setTimeout(() => {
      setLastCommandBanner(null);
    }, 3000);

    const style = feedbackStyleRef.current;
    if (style === 'chimes') {
      playVoiceStudioChime('command');
    } else if (style === 'spoken') {
      speakVoiceConfirmation(spoken);
    }
  }, []);

  const runParsedCommand = useCallback(
    (cmd: WorkspaceVoiceCommand): boolean => {
      if (cmd.type === 'voice-control') {
        if (cmd.action === 'pause') {
          voiceApiRef.current.pause();
          flashCommandFeedback(cmd.label, cmd.spoken);
          return true;
        }
        if (cmd.action === 'stop') {
          voiceApiRef.current.stop();
          flashCommandFeedback(cmd.label, cmd.spoken);
          return true;
        }
        if (cmd.action === 'close') {
          if (feedbackStyleRef.current === 'chimes') {
            playVoiceStudioChime('stop');
          } else if (feedbackStyleRef.current === 'spoken') {
            speakVoiceConfirmation(cmd.spoken);
          }
          voiceApiRef.current.stop();
          onCloseRef.current();
          return true;
        }
      }

      const customResult = onExecuteCommandRef.current?.(cmd);
      const label = typeof customResult === 'string' && customResult.trim() ? customResult : cmd.label;
      flashCommandFeedback(label, cmd.spoken);
      return true;
    },
    [flashCommandFeedback]
  );

  const voice = useRealtimeLocalVoice({
    onBeforeFinalSegment: (rawText) => {
      if (!workspaceControlRef.current) return false;
      const cmd = parseWorkspaceVoiceCommand(rawText, {
        documents: documentsRef.current,
        workspaces: workspacesRef.current,
        activeDocumentId: activeDocIdRef.current,
      });
      if (!cmd) return false;
      return runParsedCommand(cmd);
    },
    onFinalSegment: (segment) => {
      if (streamDirectlyRef.current && hasActiveDocRef.current) {
        onStreamDirectRef.current?.(segment);
      }
    },
  });

  voiceApiRef.current = {
    pause: voice.pause,
    stop: voice.stop,
  };

  useEffect(() => {
    return () => {
      if (commandBannerTimeoutRef.current !== null) {
        window.clearTimeout(commandBannerTimeoutRef.current);
      }
    };
  }, []);

  // Immediately request microphone permission & start listening when Voice Studio opens
  const prevOpenRef = useRef(false);
  useEffect(() => {
    if (isOpen && !prevOpenRef.current) {
      if (autoStart && voice.isSupported && voice.micPermission !== 'denied') {
        void voice.requestMicrophonePermission().then((ok) => {
          if (ok && feedbackStyleRef.current === 'chimes') {
            playVoiceStudioChime('start');
          }
        });
      }
    } else if (!isOpen && prevOpenRef.current) {
      voice.stop();
      setShowCommandsGuide(false);
      setShowOptions(false);
    }
    prevOpenRef.current = isOpen;
  }, [isOpen, autoStart, voice.isSupported, voice.micPermission]);

  useEffect(() => {
    const el = transcriptViewportRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [voice.transcript, voice.interimText]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        voice.stop();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose, voice.stop]);

  const handleRequestMicAndStart = async () => {
    const ok = await voice.requestMicrophonePermission();
    if (ok && feedbackStyleRef.current === 'chimes') {
      playVoiceStudioChime('start');
    }
  };

  const cycleFeedbackStyle = () => {
    setFeedbackStyle((prev) => {
      const next: VoiceFeedbackStyle =
        prev === 'chimes' ? 'spoken' : prev === 'spoken' ? 'silent' : 'chimes';
      try {
        window.localStorage.setItem(FEEDBACK_STYLE_STORAGE_KEY, next);
      } catch {
        // ignore
      }
      if (next === 'chimes') {
        playVoiceStudioChime('command');
      } else if (next === 'spoken') {
        speakVoiceConfirmation('Spoken confirmations on');
      }
      return next;
    });
  };

  const handleCopy = async () => {
    const text = `${voice.transcript} ${voice.interimText}`.trim();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleInsert = () => {
    const text = `${voice.transcript} ${voice.interimText}`.trim();
    if (!text) return;
    onInsertTranscript(text);
    setInsertedNotice('Inserted');
    if (feedbackStyle === 'chimes') playVoiceStudioChime('command');
    voice.clear();
    window.setTimeout(() => setInsertedNotice(null), 2000);
  };

  const handleCreateNote = () => {
    const text = `${voice.transcript} ${voice.interimText}`.trim();
    if (!text) return;
    voice.stop();
    onCreateNoteFromTranscript(text);
    if (feedbackStyle === 'chimes') playVoiceStudioChime('command');
    voice.clear();
    onClose();
  };

  const handleTogglePrimaryMic = () => {
    if (voice.isListening) {
      voice.pause();
      if (feedbackStyle === 'chimes') playVoiceStudioChime('stop');
    } else if (voice.isPaused) {
      voice.resume();
      if (feedbackStyle === 'chimes') playVoiceStudioChime('start');
    } else {
      void handleRequestMicAndStart();
    }
  };

  const handleClose = () => {
    voice.stop();
    onClose();
  };

  const handleRunExamplePhrase = (phrase: string) => {
    const parsed = parseWorkspaceVoiceCommand(phrase, {
      documents,
      workspaces,
      activeDocumentId,
    });
    if (parsed) {
      runParsedCommand(parsed);
    }
  };

  const commandGroups = useMemo(() => {
    const otherDocs = documents
      .filter((d) => !d.isDeleted && d.id !== activeDocumentId && d.title?.trim())
      .slice(0, 2);

    return [
      {
        group: 'Panels & Notes',
        phrases: [
          'Open sidebar',
          'Close sidebar',
          'Open tools',
          'Hide all panels',
          ...otherDocs.map((d) => `Open ${d.title.trim().slice(0, 22)}`),
        ],
      },
      {
        group: 'Tools & Views',
        phrases: [
          'Open flashcards',
          'Switch to code',
          'Reading mode',
          'Toggle theme',
          'New note',
          'Undo',
        ],
      },
    ];
  }, [documents, activeDocumentId]);

  const combinedText = `${voice.transcript} ${voice.interimText}`.trim();
  const tonalityAccent = getTonalityAccent(voice.tonality.label);
  const needsMicPermission =
    !voice.isListening &&
    !voice.isPaused &&
    voice.status !== 'requesting-mic' &&
    (voice.micPermission === 'prompt' || voice.micPermission === 'denied' || voice.micPermission === 'unknown');

  const feedbackMeta =
    feedbackStyle === 'chimes'
      ? { label: 'Chimes', Icon: Volume1, title: 'Audio chimes on (click for Spoken)' }
      : feedbackStyle === 'spoken'
      ? { label: 'Spoken', Icon: Volume2, title: 'Spoken confirmations on (click to Mute)' }
      : { label: 'Muted', Icon: VolumeX, title: 'Audio muted (click for Chimes)' };
  const FeedbackIcon = feedbackMeta.Icon;

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.aside
          key="quick-voice-capture-bar"
          initial={{ opacity: 0, y: 18, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 14, scale: 0.98 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          aria-label="Minimalist workspace voice studio"
          className="fixed bottom-16 md:bottom-4 left-1/2 -translate-x-1/2 z-[9955] w-[min(92vw,420px)] rounded-2xl border border-slate-200/95 dark:border-white/[0.12] bg-white/95 dark:bg-[#0e1018]/95 backdrop-blur-xl shadow-[0_14px_40px_rgba(15,23,42,0.14)] dark:shadow-[0_18px_48px_rgba(0,0,0,0.58)] text-slate-900 dark:text-slate-100 overflow-hidden"
        >
          {/* Compact Primary Bar */}
          <div className="px-2.5 py-2 flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleTogglePrimaryMic}
              aria-label={
                voice.isListening
                  ? 'Pause listening'
                  : needsMicPermission
                  ? 'Allow microphone and start listening'
                  : 'Start listening'
              }
              title={
                voice.isListening
                  ? 'Pause listening'
                  : needsMicPermission
                  ? 'Allow microphone access'
                  : 'Start listening'
              }
              className={`flex items-center justify-center w-8 h-8 rounded-full cursor-pointer shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-indigo-500 ${
                voice.isListening
                  ? 'bg-indigo-600 text-white ring-3 ring-indigo-500/20'
                  : voice.isPaused
                  ? 'bg-amber-500 text-white'
                  : voice.micPermission === 'denied'
                  ? 'bg-rose-600 text-white'
                  : 'bg-slate-900 dark:bg-indigo-600 text-white hover:bg-slate-800 dark:hover:bg-indigo-500'
              }`}
            >
              {voice.isListening ? (
                <Pause className="w-3.5 h-3.5" />
              ) : voice.isPaused ? (
                <Play className="w-3.5 h-3.5 ml-0.5" />
              ) : voice.micPermission === 'denied' ? (
                <MicOff className="w-3.5 h-3.5" />
              ) : (
                <Mic className="w-3.5 h-3.5" />
              )}
            </button>

            {/* Center: Either explicit Mic Permission request OR slim Waveform + Quiet Status */}
            {needsMicPermission ? (
              <div className="flex-1 min-w-0 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-medium text-slate-800 dark:text-slate-100 truncate">
                    {voice.micPermission === 'denied' ? 'Microphone blocked' : 'Allow microphone'}
                  </div>
                  <div className="text-[10px] text-slate-500 dark:text-neutral-400 truncate">
                    {voice.micPermission === 'denied'
                      ? 'Enable mic in browser bar, then retry'
                      : 'Local voice capture & workspace commands'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleRequestMicAndStart()}
                  className="px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-500 text-white text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  {voice.micPermission === 'denied' ? 'Retry' : 'Allow Mic'}
                </button>
              </div>
            ) : (
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] leading-none mb-0.5 truncate">
                  <span className="font-medium text-slate-800 dark:text-white whitespace-nowrap">
                    {voice.isListening
                      ? 'Listening'
                      : voice.isPaused
                      ? 'Paused'
                      : voice.status === 'requesting-mic'
                      ? 'Requesting mic…'
                      : 'Voice'}
                  </span>
                  {voice.isListening && (
                    <>
                      <span className="text-slate-300 dark:text-white/20" aria-hidden="true">·</span>
                      <span className={`font-medium whitespace-nowrap ${tonalityAccent.textClass}`}>
                        {voice.tonality.label}
                      </span>
                    </>
                  )}
                  <span className="text-slate-300 dark:text-white/20" aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-[10px] text-slate-500 dark:text-neutral-400 whitespace-nowrap">
                    {formatDuration(voice.elapsedSec)}
                  </span>
                  {insertedNotice && (
                    <span className="text-[10px] font-medium text-emerald-600 dark:text-emerald-400 truncate">
                      · {insertedNotice}
                    </span>
                  )}
                </div>
                <LiveVoiceWaveform
                  audioMetricsRef={voice.audioMetricsRef}
                  isListening={voice.isListening}
                  isPaused={voice.isPaused}
                  accentColor={tonalityAccent.primary}
                  secondaryColor={tonalityAccent.secondary}
                  highlightColor="#10b981"
                  commandPulseKey={commandPulseKey}
                  height={18}
                />
              </div>
            )}

            {/* Minimal Icon Controls */}
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={cycleFeedbackStyle}
                title={feedbackMeta.title}
                aria-label={`Voice feedback mode: ${feedbackMeta.label}`}
                className="p-1.5 rounded-lg text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
              >
                <FeedbackIcon className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowCommandsGuide((prev) => !prev);
                  setShowOptions(false);
                }}
                title="Voice commands"
                aria-label="Toggle voice commands"
                aria-expanded={showCommandsGuide}
                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                  showCommandsGuide
                    ? 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-300'
                    : 'text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.08]'
                }`}
              >
                <Command className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowOptions((prev) => !prev);
                  setShowCommandsGuide(false);
                }}
                title="Voice options"
                aria-label="Toggle voice options"
                aria-expanded={showOptions}
                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                  showOptions
                    ? 'bg-slate-100 dark:bg-white/[0.1] text-slate-900 dark:text-white'
                    : 'text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.08]'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={handleClose}
                title="Close (Esc)"
                aria-label="Close voice studio"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Slim Command Executed Confirmation */}
          <AnimatePresence>
            {lastCommandBanner && (
              <motion.div
                key={`cmd-${commandPulseKey}`}
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.15 }}
                className="overflow-hidden border-t border-emerald-200/80 dark:border-emerald-500/20 bg-emerald-50/85 dark:bg-emerald-950/35"
              >
                <div className="px-3 py-1 flex items-center gap-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                  <Check className="w-3 h-3 shrink-0" />
                  <span className="truncate">{lastCommandBanner}</span>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Compact Error Notice */}
          {voice.errorMessage && (
            <div className="px-3 py-1.5 border-t border-rose-200/80 dark:border-rose-500/20 bg-rose-50/90 dark:bg-rose-950/35 flex items-center justify-between gap-2 text-[11px] text-rose-700 dark:text-rose-200">
              <span className="truncate">{voice.errorMessage}</span>
              {voice.isSupported && (
                <button
                  type="button"
                  onClick={() => void handleRequestMicAndStart()}
                  className="px-2 py-0.5 rounded-md bg-rose-600 text-white text-[10px] font-medium hover:bg-rose-500 cursor-pointer shrink-0 whitespace-nowrap"
                >
                  Allow Mic
                </button>
              )}
            </div>
          )}

          {/* Optional Compact Commands Drawer */}
          <AnimatePresence>
            {showCommandsGuide && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.16 }}
                className="overflow-hidden border-t border-slate-200/80 dark:border-white/[0.08] bg-slate-50/85 dark:bg-white/[0.025]"
              >
                <div className="px-3 py-2.5 space-y-2">
                  {commandGroups.map((section) => (
                    <div key={section.group} className="space-y-1">
                      <div className="text-[10px] font-medium text-slate-400 dark:text-neutral-500">
                        {section.group}
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {section.phrases.map((phrase) => (
                          <button
                            key={phrase}
                            type="button"
                            onClick={() => handleRunExamplePhrase(phrase)}
                            className="px-2 py-0.5 rounded-md border border-slate-200/90 dark:border-white/[0.1] bg-white dark:bg-white/[0.04] hover:border-indigo-300 dark:hover:border-indigo-400/40 text-[11px] text-slate-700 dark:text-neutral-300 transition-colors cursor-pointer truncate max-w-[165px]"
                          >
                            {phrase}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Optional Minimal Settings Row */}
          <AnimatePresence>
            {showOptions && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.16 }}
                className="overflow-hidden border-t border-slate-200/80 dark:border-white/[0.08] bg-slate-50/85 dark:bg-white/[0.025]"
              >
                <div className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    {hasActiveDocument && (
                      <button
                        type="button"
                        onClick={() => setStreamDirectly((prev) => !prev)}
                        className={`cursor-pointer whitespace-nowrap transition-colors ${
                          streamDirectly
                            ? 'text-indigo-600 dark:text-indigo-300 font-medium'
                            : 'text-slate-500 dark:text-neutral-400 hover:text-slate-800 dark:hover:text-neutral-200'
                        }`}
                      >
                        Direct to note: {streamDirectly ? 'On' : 'Off'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setWorkspaceControlEnabled((prev) => !prev)}
                      className={`cursor-pointer whitespace-nowrap transition-colors ${
                        workspaceControlEnabled
                          ? 'text-indigo-600 dark:text-indigo-300 font-medium'
                          : 'text-slate-500 dark:text-neutral-400 hover:text-slate-800 dark:hover:text-neutral-200'
                      }`}
                    >
                      Commands: {workspaceControlEnabled ? 'On' : 'Off'}
                    </button>
                  </div>

                  <select
                    value={voice.language}
                    onChange={(e) => voice.setLanguage(e.target.value)}
                    aria-label="Speech recognition language"
                    className="bg-transparent text-[11px] font-medium text-slate-600 dark:text-neutral-300 focus:outline-none cursor-pointer"
                  >
                    {SPEECH_LANGUAGES.map((lang) => (
                      <option
                        key={lang.code}
                        value={lang.code}
                        className="bg-white dark:bg-neutral-900 text-slate-900 dark:text-neutral-100"
                      >
                        {lang.label}
                      </option>
                    ))}
                  </select>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Progressive Transcript & Actions — only shown once speech streams or Direct mode is on */}
          <AnimatePresence>
            {(combinedText.length > 0 || (streamDirectly && hasActiveDocument)) && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.16 }}
                className="overflow-hidden border-t border-slate-200/80 dark:border-white/[0.08]"
              >
                <div
                  ref={transcriptViewportRef}
                  className="px-3 py-2 max-h-[84px] overflow-y-auto custom-scrollbar bg-slate-50/60 dark:bg-black/25"
                >
                  <KineticStreamingWords
                    finalText={voice.transcript}
                    interimText={voice.interimText}
                    isListening={voice.isListening}
                    accentHex={tonalityAccent.primary}
                    className="text-xs leading-relaxed"
                    placeholder={`Streaming directly into “${activeDocumentTitle || 'Active Note'}”…`}
                  />
                </div>

                {combinedText.length > 0 && (
                  <div className="px-2.5 py-1.5 flex items-center justify-between gap-2 border-t border-slate-200/70 dark:border-white/[0.07] bg-white dark:bg-[#0e1018]">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={handleCopy}
                        className="p-1 rounded-md text-slate-500 hover:text-slate-900 dark:text-neutral-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.08] cursor-pointer"
                        title="Copy"
                        aria-label="Copy transcript"
                      >
                        {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={voice.clear}
                        className="p-1 rounded-md text-slate-500 hover:text-rose-600 dark:text-neutral-400 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-white/[0.08] cursor-pointer"
                        title="Clear"
                        aria-label="Clear transcript"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                      <span className="text-[10px] font-mono tabular-nums text-slate-400 dark:text-neutral-500 ml-1">
                        {voice.wordCount}w
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleCreateNote}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 dark:border-white/[0.12] text-[11px] font-medium text-slate-700 dark:text-neutral-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] cursor-pointer whitespace-nowrap"
                      >
                        <FilePlus2 className="w-3 h-3" />
                        <span>New Note</span>
                      </button>
                      {hasActiveDocument && (
                        <button
                          type="button"
                          onClick={handleInsert}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-500 text-[11px] font-medium text-white cursor-pointer whitespace-nowrap"
                        >
                          <CornerDownLeft className="w-3 h-3" />
                          <span>Insert</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </motion.aside>
      )}
    </AnimatePresence>
  );
};
