import { useCallback, useEffect, useRef, useState } from 'react';

export type LocalVoiceStatus =
  | 'idle'
  | 'requesting-mic'
  | 'listening'
  | 'paused'
  | 'unsupported'
  | 'error';

export type MicPermissionState = 'unknown' | 'prompt' | 'granted' | 'denied' | 'unsupported';

export type VoiceCommandKind = 'new-paragraph' | 'new-line' | 'bullet' | 'heading';

export type VoiceTonalityLabel = 'Listening' | 'Calm' | 'Clear' | 'Expressive' | 'Soft';

export interface LiveAudioMetrics {
  rms: number;
  bass: number;
  mid: number;
  treble: number;
  peak: number;
  pitchHz: number;
  pitchNorm: number; // 0..1 normalized vocal register (85Hz..320Hz)
  brightness: number; // 0..1 spectral brightness
  bins: Float32Array;
}

export interface LiveTonalitySnapshot {
  label: VoiceTonalityLabel;
  pitchHz: number;
  wpm: number;
  clarityScore: number; // 0..1 vocal signal presence
}

export interface FinalSpeechSegment {
  id: string;
  text: string;
  timestamp: number;
  command?: VoiceCommandKind;
}

export interface SpeechLanguageOption {
  code: string;
  label: string;
}

export const SPEECH_LANGUAGES: SpeechLanguageOption[] = [
  { code: 'en-US', label: 'English (US)' },
  { code: 'en-GB', label: 'English (UK)' },
  { code: 'en-IN', label: 'English (India)' },
  { code: 'es-ES', label: 'Español' },
  { code: 'fr-FR', label: 'Français' },
  { code: 'de-DE', label: 'Deutsch' },
  { code: 'hi-IN', label: 'हिन्दी' },
  { code: 'ja-JP', label: '日本語' },
];

interface UseRealtimeLocalVoiceOptions {
  initialLanguage?: string;
  /**
   * Optional interceptor called on each raw finalized phrase before it is
   * formatted/appended to the transcript. Return `true` if handled as a
   * workspace command so the command phrase is not inserted into the note.
   */
  onBeforeFinalSegment?: (rawText: string) => boolean;
  onFinalSegment?: (segment: FinalSpeechSegment) => void;
  onInterimChange?: (interim: string) => void;
}

function getSpeechRecognitionCtor(): (new () => any) | null {
  if (typeof window === 'undefined') return null;
  return (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition || null;
}

/**
 * Lightweight real-time autocorrelation pitch detector (Hz) for human voice (75–380 Hz).
 */
function estimateVoicePitchHz(timeData: Float32Array, sampleRate: number): number {
  const size = timeData.length;
  let rms = 0;
  for (let i = 0; i < size; i++) {
    rms += timeData[i] * timeData[i];
  }
  rms = Math.sqrt(rms / size);
  if (rms < 0.014) return 0;

  const minLag = Math.max(2, Math.floor(sampleRate / 380));
  const maxLag = Math.min(size - 2, Math.floor(sampleRate / 75));

  let bestLag = -1;
  let bestCorr = 0;
  for (let lag = minLag; lag <= maxLag; lag++) {
    let corr = 0;
    const limit = size - lag;
    for (let i = 0; i < limit; i++) {
      corr += timeData[i] * timeData[i + lag];
    }
    corr /= limit;
    if (corr > bestCorr) {
      bestCorr = corr;
      bestLag = lag;
    }
  }

  if (bestLag === -1 || bestCorr < rms * rms * 0.35) return 0;
  return sampleRate / bestLag;
}

export function applyVoiceCommands(
  rawText: string,
  enabled: boolean
): { text: string; command?: VoiceCommandKind } {
  const trimmed = rawText.trim();
  if (!trimmed) return { text: '' };
  if (!enabled) return { text: trimmed };

  const lower = trimmed.toLowerCase();
  if (lower === 'new paragraph' || lower === 'next paragraph') {
    return { text: '', command: 'new-paragraph' };
  }
  if (lower === 'new line' || lower === 'next line') {
    return { text: '', command: 'new-line' };
  }
  if (lower.startsWith('bullet point ') || lower.startsWith('bullet ')) {
    const body = trimmed.replace(/^bullet(\s+point)?\s+/i, '').trim();
    return { text: body ? `- ${body}` : '', command: 'bullet' };
  }
  if (lower.startsWith('heading ')) {
    const body = trimmed.replace(/^heading\s+/i, '').trim();
    return { text: body ? `## ${body}` : '', command: 'heading' };
  }

  let formatted = trimmed
    .replace(/\s+\bperiod\b/gi, '.')
    .replace(/\s+\bfull stop\b/gi, '.')
    .replace(/\s+\bcomma\b/gi, ',')
    .replace(/\s+\bquestion mark\b/gi, '?')
    .replace(/\s+\bexclamation mark\b/gi, '!')
    .replace(/\s+\bcolon\b/gi, ':')
    .replace(/\bnew line\b/gi, '\n')
    .replace(/\bnew paragraph\b/gi, '\n\n')
    .replace(/\s+([.,?!:])/g, '$1')
    .trim();

  if (formatted.length > 0) {
    formatted = formatted.charAt(0).toUpperCase() + formatted.slice(1);
    if (
      !/[.?!:]$/.test(formatted) &&
      /^(Who|What|Where|When|Why|How|Should|Could|Would|Can|Is|Are|Do|Does|Did)\b/.test(formatted) &&
      formatted.split(/\s+/).length >= 4
    ) {
      formatted = `${formatted}?`;
    }
  }

  return { text: formatted };
}

export function useRealtimeLocalVoice(options: UseRealtimeLocalVoiceOptions = {}) {
  const {
    initialLanguage = 'en-US',
    onBeforeFinalSegment,
    onFinalSegment,
    onInterimChange,
  } = options;

  const isSupported = typeof window !== 'undefined' && Boolean(getSpeechRecognitionCtor());

  const [status, setStatus] = useState<LocalVoiceStatus>(isSupported ? 'idle' : 'unsupported');
  const [micPermission, setMicPermission] = useState<MicPermissionState>(() => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      return 'unsupported';
    }
    return 'prompt';
  });
  const [language, setLanguage] = useState<string>(initialLanguage);
  const [voiceCommandsEnabled, setVoiceCommandsEnabled] = useState<boolean>(true);
  const [segments, setSegments] = useState<FinalSpeechSegment[]>([]);
  const [interimText, setInterimText] = useState<string>('');
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [tonality, setTonality] = useState<LiveTonalitySnapshot>({
    label: 'Listening',
    pitchHz: 0,
    wpm: 0,
    clarityScore: 0,
  });

  const audioMetricsRef = useRef<LiveAudioMetrics>({
    rms: 0,
    bass: 0,
    mid: 0,
    treble: 0,
    peak: 0,
    pitchHz: 0,
    pitchNorm: 0.45,
    brightness: 0.35,
    bins: new Float32Array(32),
  });

  const recognitionRef = useRef<any>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const restartTimeoutRef = useRef<number | null>(null);
  const shouldBeListeningRef = useRef<boolean>(false);
  const isPausedRef = useRef<boolean>(false);
  const voiceCommandsRef = useRef<boolean>(voiceCommandsEnabled);
  voiceCommandsRef.current = voiceCommandsEnabled;

  // Rolling word timestamps for real live speaking WPM cadence
  const wordEventsRef = useRef<Array<{ ts: number; words: number }>>([]);
  const lastTonalityUiUpdateRef = useRef<number>(0);

  const onBeforeFinalRef = useRef(onBeforeFinalSegment);
  onBeforeFinalRef.current = onBeforeFinalSegment;
  const onFinalSegmentRef = useRef(onFinalSegment);
  onFinalSegmentRef.current = onFinalSegment;
  const onInterimChangeRef = useRef(onInterimChange);
  onInterimChangeRef.current = onInterimChange;

  // Query live browser microphone permission state and listen for changes
  useEffect(() => {
    if (typeof navigator === 'undefined') return;
    if (!navigator.mediaDevices?.getUserMedia) {
      setMicPermission('unsupported');
      return;
    }
    let active = true;
    let statusHandle: PermissionStatus | null = null;
    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'microphone' as PermissionName })
        .then((perm) => {
          if (!active) return;
          statusHandle = perm;
          const syncState = () => {
            if (!active) return;
            if (perm.state === 'granted' || perm.state === 'denied' || perm.state === 'prompt') {
              setMicPermission(perm.state);
            }
          };
          syncState();
          perm.onchange = syncState;
        })
        .catch(() => {
          // Safari/older browsers don't support permissions.query('microphone') — keep 'prompt'
        });
    }
    return () => {
      active = false;
      if (statusHandle) {
        statusHandle.onchange = null;
      }
    };
  }, []);

  const fullTranscript = segments
    .map((s) => (s.command === 'new-paragraph' ? '\n\n' : s.command === 'new-line' ? '\n' : s.text))
    .join(' ')
    .replace(/ *\n+ */g, (m) => (m.includes('\n\n') ? '\n\n' : '\n'))
    .trim();

  const combinedTextForCount = `${fullTranscript} ${interimText}`.trim();
  const wordCount = combinedTextForCount ? combinedTextForCount.split(/\s+/).filter(Boolean).length : 0;

  const computeRollingWpm = () => {
    const now = Date.now();
    const windowMs = 20_000;
    wordEventsRef.current = wordEventsRef.current.filter((e) => now - e.ts <= windowMs);
    const events = wordEventsRef.current;
    if (events.length === 0) return 0;
    const totalW = events.reduce((s, e) => s + e.words, 0);
    const spanSec = Math.max(4, (now - events[0].ts) / 1000);
    return Math.min(240, Math.round((totalW / spanSec) * 60));
  };

  const resetAudioMetrics = () => {
    const m = audioMetricsRef.current;
    m.rms = 0;
    m.bass = 0;
    m.mid = 0;
    m.treble = 0;
    m.peak = 0;
    m.pitchHz = 0;
    m.pitchNorm = 0.45;
    m.brightness = 0.35;
    m.bins.fill(0);
    setTonality({ label: 'Listening', pitchHz: 0, wpm: 0, clarityScore: 0 });
  };

  const teardownAudio = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      try {
        void audioCtxRef.current.close();
      } catch {
        // ignore
      }
      audioCtxRef.current = null;
    }
    analyserRef.current = null;
    resetAudioMetrics();
  };

  const teardownRecognition = () => {
    if (restartTimeoutRef.current !== null) {
      window.clearTimeout(restartTimeoutRef.current);
      restartTimeoutRef.current = null;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onresult = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
  };

  const stopTimer = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const stop = useCallback(() => {
    shouldBeListeningRef.current = false;
    isPausedRef.current = false;
    stopTimer();
    teardownRecognition();
    teardownAudio();
    setInterimText('');
    onInterimChangeRef.current?.('');
    setStatus((prev) => (prev === 'unsupported' ? 'unsupported' : 'idle'));
  }, []);

  const startAudioAnalyser = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setMicPermission('unsupported');
      throw new Error('Microphone access requires a secure browser context (HTTPS) with getUserMedia support.');
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      setMicPermission('granted');
      mediaStreamRef.current = stream;

      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;

      const audioCtx = new AudioCtx();
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume();
      }
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.78;
      source.connect(analyser);

      audioCtxRef.current = audioCtx;
      analyserRef.current = analyser;

      const freqData = new Uint8Array(analyser.frequencyBinCount);
      const floatTimeData = new Float32Array(analyser.fftSize);

      const sampleLoop = () => {
        if (!analyserRef.current) return;
        analyserRef.current.getByteFrequencyData(freqData);
        analyserRef.current.getFloatTimeDomainData(floatTimeData);

        let sumSq = 0;
        for (let i = 0; i < floatTimeData.length; i++) {
          sumSq += floatTimeData[i] * floatTimeData[i];
        }
        const instantRms = Math.min(1, Math.sqrt(sumSq / floatTimeData.length) * 3.4);

        let bassSum = 0;
        let midSum = 0;
        let trebleSum = 0;
        for (let i = 1; i < 12; i++) bassSum += freqData[i];
        for (let i = 12; i < 48; i++) midSum += freqData[i];
        for (let i = 48; i < 110; i++) trebleSum += freqData[i];

        const bass = Math.min(1, bassSum / (11 * 215));
        const mid = Math.min(1, midSum / (36 * 195));
        const treble = Math.min(1, trebleSum / (62 * 165));
        const rawBrightness = (mid * 0.55 + treble * 0.95) / Math.max(0.18, bass + mid + treble);
        const rawPitch = !isPausedRef.current
          ? estimateVoicePitchHz(floatTimeData, audioCtx.sampleRate)
          : 0;

        const m = audioMetricsRef.current;
        const pausedDamp = isPausedRef.current ? 0.06 : 1;
        m.rms += (instantRms * pausedDamp - m.rms) * 0.28;
        m.bass += (bass * pausedDamp - m.bass) * 0.26;
        m.mid += (mid * pausedDamp - m.mid) * 0.28;
        m.treble += (treble * pausedDamp - m.treble) * 0.3;
        m.peak = Math.max(m.peak * 0.94, m.rms);
        m.brightness += (Math.min(1, rawBrightness) - m.brightness) * 0.2;

        if (rawPitch > 75 && rawPitch < 380) {
          m.pitchHz = m.pitchHz > 0 ? m.pitchHz * 0.72 + rawPitch * 0.28 : rawPitch;
          const norm = Math.max(0, Math.min(1, (m.pitchHz - 85) / (300 - 85)));
          m.pitchNorm += (norm - m.pitchNorm) * 0.22;
        }

        const step = Math.max(1, Math.floor(freqData.length / m.bins.length));
        for (let b = 0; b < m.bins.length; b++) {
          const target = Math.min(1, (freqData[b * step] / 225) * pausedDamp);
          m.bins[b] += (target - m.bins[b]) * 0.32;
        }

        const now = performance.now();
        if (now - lastTonalityUiUpdateRef.current >= 320) {
          lastTonalityUiUpdateRef.current = now;
          const wpm = computeRollingWpm();
          let label: VoiceTonalityLabel = 'Listening';
          if (m.rms > 0.06 && !isPausedRef.current) {
            if (m.rms < 0.16) {
              label = 'Soft';
            } else if (m.rms > 0.44 || (m.brightness > 0.68 && m.pitchNorm > 0.55) || wpm > 155) {
              label = 'Expressive';
            } else if (m.pitchNorm < 0.38 && m.rms < 0.34) {
              label = 'Calm';
            } else {
              label = 'Clear';
            }
          }
          setTonality({
            label,
            pitchHz: Math.round(m.pitchHz),
            wpm,
            clarityScore: Math.min(1, m.rms * 2.2),
          });
        }

        rafRef.current = requestAnimationFrame(sampleLoop);
      };

      rafRef.current = requestAnimationFrame(sampleLoop);
    } catch (err: any) {
      const name = String(err?.name || '');
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setMicPermission('denied');
        throw new Error('Microphone permission denied. Allow microphone access in your browser bar, then click Allow Mic.');
      }
      if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        throw new Error('No microphone was found on this device. Connect a microphone and retry.');
      }
      if (name === 'NotReadableError' || name === 'TrackStartError') {
        throw new Error('Microphone is busy in another app or tab. Close other recordings and retry.');
      }
      throw new Error(err?.message || 'Could not access microphone.');
    }
  };

  const launchSpeechRecognizer = useCallback((langCode: string) => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setStatus('unsupported');
      setErrorMessage('Live browser speech recognition works in Chrome, Edge, Arc, and Safari.');
      return;
    }

    teardownRecognition();
    const recognition = new Ctor();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    recognition.lang = langCode;

    recognition.onresult = (event: any) => {
      if (isPausedRef.current) return;
      let nextInterim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const text = String(res?.[0]?.transcript || '');
        if (res.isFinal) {
          const rawTrimmed = text.trim();
          const spokenWords = rawTrimmed ? rawTrimmed.split(/\s+/).filter(Boolean).length : 0;
          if (spokenWords > 0) {
            wordEventsRef.current.push({ ts: Date.now(), words: spokenWords });
          }

          if (rawTrimmed && onBeforeFinalRef.current?.(rawTrimmed)) {
            continue;
          }

          const parsed = applyVoiceCommands(text, voiceCommandsRef.current);
          if (parsed.text || parsed.command) {
            const seg: FinalSpeechSegment = {
              id: `seg-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
              text: parsed.text,
              timestamp: Date.now(),
              command: parsed.command,
            };
            setSegments((prev) => [...prev, seg]);
            onFinalSegmentRef.current?.(seg);
          }
        } else {
          nextInterim += text;
        }
      }
      const cleanedInterim = nextInterim.trim();
      setInterimText(cleanedInterim);
      onInterimChangeRef.current?.(cleanedInterim);
    };

    recognition.onerror = (event: any) => {
      const code = String(event?.error || '');
      if (code === 'no-speech' || code === 'aborted') {
        return;
      }
      if (code === 'not-allowed' || code === 'service-not-allowed') {
        shouldBeListeningRef.current = false;
        setMicPermission('denied');
        setErrorMessage('Microphone permission is blocked. Allow microphone access in your browser site settings.');
        setStatus('error');
        stopTimer();
        teardownAudio();
        return;
      }
      if (code === 'network') {
        setErrorMessage('Browser speech service needs an active connection to decode audio.');
      }
    };

    recognition.onend = () => {
      if (!shouldBeListeningRef.current || isPausedRef.current) return;
      restartTimeoutRef.current = window.setTimeout(() => {
        if (!shouldBeListeningRef.current || isPausedRef.current) return;
        try {
          recognition.start();
        } catch {
          launchSpeechRecognizer(langCode);
        }
      }, 140);
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      // ignore duplicate start race
    }
  }, []);

  const start = useCallback(async (): Promise<boolean> => {
    if (!isSupported) {
      setStatus('unsupported');
      setErrorMessage('Browser speech recognition is unavailable in this browser. Try Chrome, Edge, or Safari.');
      return false;
    }
    setErrorMessage(null);
    setStatus('requesting-mic');
    shouldBeListeningRef.current = true;
    isPausedRef.current = false;

    try {
      await startAudioAnalyser();
      if (!shouldBeListeningRef.current) {
        teardownAudio();
        return false;
      }
      launchSpeechRecognizer(language);
      setStatus('listening');
      stopTimer();
      timerRef.current = window.setInterval(() => {
        if (!isPausedRef.current) {
          setElapsedSec((prev) => prev + 1);
        }
      }, 1000);
      return true;
    } catch (err: any) {
      shouldBeListeningRef.current = false;
      teardownRecognition();
      teardownAudio();
      setStatus('error');
      setErrorMessage(err?.message || 'Could not start microphone.');
      return false;
    }
  }, [isSupported, language, launchSpeechRecognizer]);

  /**
   * Explicitly requests browser microphone permission inside a direct user click
   * and immediately begins live listening if granted.
   */
  const requestMicrophonePermission = useCallback(async (): Promise<boolean> => {
    return start();
  }, [start]);

  const pause = useCallback(() => {
    if (!shouldBeListeningRef.current) return;
    isPausedRef.current = true;
    teardownRecognition();
    setInterimText('');
    onInterimChangeRef.current?.('');
    setStatus('paused');
  }, []);

  const resume = useCallback(() => {
    if (!shouldBeListeningRef.current) {
      void start();
      return;
    }
    isPausedRef.current = false;
    launchSpeechRecognizer(language);
    setStatus('listening');
  }, [language, launchSpeechRecognizer, start]);

  const clear = useCallback(() => {
    setSegments([]);
    setInterimText('');
    setElapsedSec(0);
    setErrorMessage(null);
    wordEventsRef.current = [];
    onInterimChangeRef.current?.('');
  }, []);

  const changeLanguage = useCallback(
    (nextLang: string) => {
      setLanguage(nextLang);
      if (shouldBeListeningRef.current && !isPausedRef.current) {
        launchSpeechRecognizer(nextLang);
      }
    },
    [launchSpeechRecognizer]
  );

  useEffect(() => {
    return () => {
      shouldBeListeningRef.current = false;
      stopTimer();
      teardownRecognition();
      teardownAudio();
    };
  }, []);

  return {
    status,
    micPermission,
    isSupported,
    isListening: status === 'listening',
    isPaused: status === 'paused',
    language,
    setLanguage: changeLanguage,
    voiceCommandsEnabled,
    setVoiceCommandsEnabled,
    segments,
    transcript: fullTranscript,
    interimText,
    elapsedSec,
    wordCount,
    tonality,
    errorMessage,
    audioMetricsRef,
    requestMicrophonePermission,
    start,
    pause,
    resume,
    stop,
    clear,
  };
}
