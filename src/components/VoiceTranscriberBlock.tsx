import React, { useEffect, useRef, useState } from 'react';
import { MotionConfig } from 'motion/react';
import {
  AlertCircle,
  ArrowDownToLine,
  Check,
  Copy,
  Globe,
  Mic,
  Pause,
  Play,
  Square,
  Trash2,
} from 'lucide-react';
import { ContentBlock } from '../types';
import {
  FinalSpeechSegment,
  SPEECH_LANGUAGES,
  useRealtimeLocalVoice,
} from '../hooks/useRealtimeLocalVoice';
import {
  KineticStreamingWords,
  LiveVoiceWaveform,
} from './LiquidVoiceVisuals';

interface VoiceTranscriberBlockProps {
  block: ContentBlock;
  documentTitle?: string;
  readOnly?: boolean;
  onUpdateBlock: (updates: Partial<ContentBlock>) => void;
  onInsertBlocks?: (newBlocks: ContentBlock[], afterBlockId?: string) => void;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const VoiceTranscriberBlock: React.FC<VoiceTranscriberBlockProps> = ({
  block,
  readOnly = false,
  onUpdateBlock,
  onInsertBlocks,
}) => {
  const initialTranscript = block.audioData?.transcript ?? block.content ?? '';
  const [savedTranscript, setSavedTranscript] = useState<string>(initialTranscript);
  const [autoInsertLive, setAutoInsertLive] = useState<boolean>(true);
  const [insertedCount, setInsertedCount] = useState<number>(block.audioData?.insertedCount || 0);
  const [copied, setCopied] = useState<boolean>(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const savedTranscriptRef = useRef<string>(initialTranscript);
  const autoInsertRef = useRef<boolean>(autoInsertLive);
  const insertedCountRef = useRef<number>(insertedCount);
  const lastInsertedBlockIdRef = useRef<string>(block.id);
  const onInsertBlocksRef = useRef(onInsertBlocks);
  const onUpdateBlockRef = useRef(onUpdateBlock);
  autoInsertRef.current = autoInsertLive;
  insertedCountRef.current = insertedCount;
  onInsertBlocksRef.current = onInsertBlocks;
  onUpdateBlockRef.current = onUpdateBlock;

  const flashNotice = (msg: string) => {
    setStatusNotice(msg);
    window.setTimeout(() => {
      setStatusNotice((cur) => (cur === msg ? null : cur));
    }, 2800);
  };

  const persistTranscript = (nextText: string, extra?: Partial<NonNullable<ContentBlock['audioData']>>) => {
    savedTranscriptRef.current = nextText;
    setSavedTranscript(nextText);
    onUpdateBlockRef.current({
      content: nextText,
      audioData: {
        transcript: nextText,
        durationSec: extra?.durationSec ?? block.audioData?.durationSec,
        recordedAt: extra?.recordedAt ?? new Date().toISOString(),
        insertedCount: extra?.insertedCount ?? insertedCountRef.current,
        ...extra,
      },
    });
  };

  const handleSegmentFromVoice = (segment: FinalSpeechSegment) => {
    const prev = savedTranscriptRef.current;
    let next = prev;
    if (segment.command === 'new-paragraph') {
      next = prev ? `${prev.trimEnd()}\n\n` : '';
    } else if (segment.command === 'new-line') {
      next = prev ? `${prev.trimEnd()}\n` : '';
    } else if (segment.text) {
      const sep = !prev || prev.endsWith('\n') ? '' : ' ';
      next = `${prev}${sep}${segment.text}`;
    }

    persistTranscript(next);

    // Live-stream finalized phrases directly into note blocks below when enabled
    if (autoInsertRef.current && !readOnly && onInsertBlocksRef.current && segment.text) {
      const isHeading = segment.command === 'heading' || segment.text.startsWith('## ');
      const isBullet = segment.command === 'bullet' || segment.text.startsWith('- ');
      const cleanBody = isHeading
        ? segment.text.replace(/^##\s+/, '').trim()
        : isBullet
        ? segment.text.replace(/^-\s+/, '').trim()
        : segment.text.trim();

      if (cleanBody) {
        const newBlock: ContentBlock = isHeading
          ? {
              id: `b-voice-h-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              type: 'heading',
              headingLevel: 3,
              content: cleanBody,
            }
          : {
              id: `b-voice-p-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              type: 'paragraph',
              content: isBullet ? `- ${cleanBody}` : cleanBody,
            };

        onInsertBlocksRef.current([newBlock], lastInsertedBlockIdRef.current);
        lastInsertedBlockIdRef.current = newBlock.id;
        const nextCount = insertedCountRef.current + 1;
        setInsertedCount(nextCount);
        persistTranscript(next, { insertedCount: nextCount });
      }
    }
  };

  const voice = useRealtimeLocalVoice({
    onFinalSegment: handleSegmentFromVoice,
  });

  useEffect(() => {
    const incoming = block.audioData?.transcript ?? block.content ?? '';
    if (!voice.isListening && incoming !== savedTranscriptRef.current) {
      savedTranscriptRef.current = incoming;
      setSavedTranscript(incoming);
    }
  }, [block.audioData?.transcript, block.content, voice.isListening]);

  const handleToggleMic = () => {
    if (readOnly) return;
    if (voice.isListening) {
      voice.pause();
    } else if (voice.isPaused) {
      voice.resume();
    } else {
      void voice.start();
    }
  };

  const handleInsertFullTranscript = () => {
    if (!onInsertBlocks || readOnly) return;
    const raw = `${savedTranscript} ${voice.interimText}`.trim();
    if (!raw) return;

    const paragraphs = raw
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean);

    const newBlocks: ContentBlock[] = paragraphs.map((p, idx) => {
      if (p.startsWith('## ')) {
        return {
          id: `b-voice-h-${Date.now()}-${idx}`,
          type: 'heading',
          headingLevel: 3,
          content: p.replace(/^##\s+/, '').trim(),
        };
      }
      return {
        id: `b-voice-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        type: 'paragraph',
        content: p,
      };
    });

    onInsertBlocks(newBlocks, lastInsertedBlockIdRef.current);
    lastInsertedBlockIdRef.current = newBlocks[newBlocks.length - 1].id;
    const nextCount = insertedCount + newBlocks.length;
    setInsertedCount(nextCount);
    persistTranscript(savedTranscript, { insertedCount: nextCount });
    flashNotice(`Inserted ${newBlocks.length} block${newBlocks.length > 1 ? 's' : ''} below`);
  };

  const handleCopy = async () => {
    const text = `${savedTranscript} ${voice.interimText}`.trim();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleClear = () => {
    voice.clear();
    persistTranscript('', { insertedCount: 0, durationSec: 0 });
    setInsertedCount(0);
    lastInsertedBlockIdRef.current = block.id;
  };

  const combinedWordCount = `${savedTranscript} ${voice.interimText}`
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;

  return (
    <MotionConfig reducedMotion="user">
      <div className="rounded-2xl border border-slate-200 dark:border-neutral-800 bg-slate-50/80 dark:bg-[#0d0f17] overflow-hidden transition-colors">
        {/* Header Bar: Liquid Reactive Orb + Live Spline Waveform + Controls */}
        <div className="px-4 py-3 flex flex-wrap items-center gap-3.5 border-b border-slate-200/80 dark:border-white/[0.08] bg-white/85 dark:bg-white/[0.02]">
          <button
            type="button"
            disabled={readOnly}
            onClick={handleToggleMic}
            aria-label={voice.isListening ? 'Pause voice transcription' : 'Start voice transcription'}
            title={voice.isListening ? 'Pause voice transcription' : 'Start voice transcription'}
            className={`relative w-10 h-10 rounded-full flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50 transition-colors focus-visible:outline-2 focus-visible:outline-indigo-500 ${
              voice.isListening
                ? 'bg-indigo-600 text-white shadow-sm ring-4 ring-indigo-500/20'
                : voice.isPaused
                ? 'bg-amber-500 text-white shadow-sm'
                : 'bg-slate-900 dark:bg-indigo-600 text-white hover:bg-slate-800 dark:hover:bg-indigo-500'
            }`}
          >
            {voice.isListening ? (
              <Pause className="w-4 h-4" />
            ) : voice.isPaused ? (
              <Play className="w-4 h-4 ml-0.5" />
            ) : (
              <Mic className="w-4 h-4" />
            )}
          </button>

          <div className="flex-1 min-w-[180px] space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs">
                <span className="font-semibold text-slate-900 dark:text-white">
                  {voice.isListening
                    ? 'Listening in real time'
                    : voice.isPaused
                    ? 'Dictation paused'
                    : 'Realtime Voice Note'}
                </span>
                <span className="text-slate-300 dark:text-white/20" aria-hidden="true">
                  ·
                </span>
                <span className="text-[11px] text-slate-500 dark:text-neutral-400">
                  100% browser-local
                </span>
                <span className="text-slate-300 dark:text-white/20" aria-hidden="true">
                  ·
                </span>
                <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-neutral-400">
                  {formatDuration(voice.elapsedSec || block.audioData?.durationSec || 0)}
                </span>
                <span className="text-slate-300 dark:text-white/20" aria-hidden="true">
                  ·
                </span>
                <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-neutral-400">
                  {combinedWordCount} {combinedWordCount === 1 ? 'word' : 'words'}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <label className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-neutral-400">
                  <Globe className="w-3 h-3" />
                  <select
                    value={voice.language}
                    onChange={(e) => voice.setLanguage(e.target.value)}
                    aria-label="Transcription language"
                    className="bg-transparent text-[11px] font-medium text-slate-700 dark:text-neutral-300 focus:outline-none cursor-pointer"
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
                </label>

                {(voice.isListening || voice.isPaused) && (
                  <button
                    type="button"
                    onClick={voice.stop}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-500/25 text-[11px] font-medium transition-colors cursor-pointer"
                  >
                    <Square className="w-3 h-3 fill-current" />
                    <span>Stop</span>
                  </button>
                )}
              </div>
            </div>

            <LiveVoiceWaveform
              audioMetricsRef={voice.audioMetricsRef}
              isListening={voice.isListening}
              isPaused={voice.isPaused}
              accentColor="#6366f1"
              secondaryColor="#a855f7"
              height={28}
            />
          </div>
        </div>

        {/* Error / Unsupported Browser Notice */}
        {voice.errorMessage && (
          <div className="px-4 py-2 bg-rose-50 dark:bg-rose-950/35 border-b border-rose-200/80 dark:border-rose-500/20 flex items-center justify-between gap-2 text-xs text-rose-700 dark:text-rose-200">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{voice.errorMessage}</span>
            </div>
            {voice.isSupported && (
              <button
                type="button"
                onClick={() => void voice.start()}
                className="px-2.5 py-1 rounded-md bg-rose-600 text-white text-[11px] font-medium hover:bg-rose-500 cursor-pointer shrink-0"
              >
                Try again
              </button>
            )}
          </div>
        )}

        {/* Live Kinetic Streaming Transcript / Editable Area */}
        <div className="px-4 py-3.5">
          {voice.isListening ? (
            <KineticStreamingWords
              finalText={savedTranscript}
              interimText={voice.interimText}
              isListening={voice.isListening}
              accentHex="#6366f1"
              placeholder="Listening… speak naturally. Try saying “new paragraph”, “bullet point”, or “heading”."
              className="min-h-[68px]"
            />
          ) : (
            <textarea
              value={savedTranscript}
              readOnly={readOnly}
              onChange={(e) => persistTranscript(e.target.value)}
              placeholder="Click the microphone to start speaking — words stream in real time with zero cloud upload."
              rows={Math.max(3, Math.min(8, Math.ceil((savedTranscript.length || 1) / 76)))}
              className="w-full bg-transparent text-sm leading-relaxed text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-neutral-500 focus:outline-none resize-none"
            />
          )}
        </div>

        {/* Footer Controls */}
        {!readOnly && (
          <div className="px-4 py-2.5 border-t border-slate-200/75 dark:border-white/[0.07] bg-white/70 dark:bg-white/[0.015] flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 dark:text-neutral-400">
              {onInsertBlocks && (
                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={autoInsertLive}
                    onChange={(e) => setAutoInsertLive(e.target.checked)}
                    className="rounded border-slate-300 dark:border-neutral-700 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                  />
                  <span>Auto-insert blocks as I speak</span>
                </label>
              )}

              <button
                type="button"
                onClick={() => voice.setVoiceCommandsEnabled((prev) => !prev)}
                className="hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
              >
                Voice commands: {voice.voiceCommandsEnabled ? 'On' : 'Off'}
              </button>

              {statusNotice && (
                <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                  · {statusNotice}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              {savedTranscript.trim().length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={handleCopy}
                    title="Copy transcript"
                    className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-neutral-400 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={handleClear}
                    title="Clear transcript"
                    className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 dark:text-neutral-400 dark:hover:text-rose-400 hover:bg-slate-200/60 dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                  {onInsertBlocks && (
                    <button
                      type="button"
                      onClick={handleInsertFullTranscript}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-500 text-xs font-medium text-white transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <ArrowDownToLine className="w-3.5 h-3.5" />
                      <span>Insert as blocks</span>
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </MotionConfig>
  );
};
