import React, { useEffect, useRef, useState } from 'react';
import { Camera, Download, Film, Scissors, Upload } from 'lucide-react';
import type { StudioCanvasNode } from '../../types/studio';

interface BrowserMediaProcessorProps {
  videoNodes: StudioCanvasNode[];
  onStageFrameToCanvas: (payload: { title: string; dataUrl: string }) => void;
  onStageTrimmedClipToCanvas: (payload: { title: string; dataUrl: string }) => void;
  darkMode: boolean;
}

export const BrowserMediaProcessor: React.FC<BrowserMediaProcessorProps> = ({
  videoNodes,
  onStageFrameToCanvas,
  onStageTrimmedClipToCanvas,
  darkMode,
}) => {
  const [selectedSourceUrl, setSelectedSourceUrl] = useState<string>(videoNodes[0]?.mediaUrl || '');
  const [sourceName, setSourceName] = useState<string>(videoNodes[0]?.title || 'Browser Media Clip');
  const [durationSec, setDurationSec] = useState<number>(0);
  const [currentTimeSec, setCurrentTimeSec] = useState<number>(0);
  const [trimStart, setTrimStart] = useState<number>(0);
  const [trimEnd, setTrimEnd] = useState<number>(0);
  const [processing, setProcessing] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    };
  }, []);

  const handleUploadFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    const url = URL.createObjectURL(file);
    objectUrlRef.current = url;
    setSelectedSourceUrl(url);
    setSourceName(file.name.replace(/\.[^/.]+$/, ''));
    setStatusNote(`Loaded local file: ${file.name}`);
    e.target.value = '';
  };

  const handleCaptureKeyframe = () => {
    const vid = videoRef.current;
    if (!vid || vid.videoWidth === 0 || vid.videoHeight === 0) {
      setStatusNote('Load a video frame first before capturing.');
      return;
    }
    const offscreen = document.createElement('canvas');
    offscreen.width = vid.videoWidth;
    offscreen.height = vid.videoHeight;
    const ctx = offscreen.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(vid, 0, 0, offscreen.width, offscreen.height);
    const dataUrl = offscreen.toDataURL('image/png');
    onStageFrameToCanvas({
      title: `${sourceName} @ ${currentTimeSec.toFixed(1)}s`,
      dataUrl,
    });
    setStatusNote(`Extracted frame at ${currentTimeSec.toFixed(1)}s onto canvas.`);
  };

  const handleExportTrimmedWebm = async () => {
    const vid = videoRef.current;
    if (!vid || vid.videoWidth === 0 || typeof MediaRecorder === 'undefined') {
      setStatusNote('MediaRecorder video export is unavailable in this browser or no video is loaded.');
      return;
    }
    const start = Math.max(0, trimStart);
    const end = Math.max(start + 0.4, trimEnd || durationSec || 2);
    setProcessing(true);
    setStatusNote(`Recording trimmed segment (${start.toFixed(1)}s - ${end.toFixed(1)}s)...`);

    try {
      const offscreen = document.createElement('canvas');
      offscreen.width = Math.min(1280, vid.videoWidth);
      offscreen.height = Math.round((offscreen.width / vid.videoWidth) * vid.videoHeight);
      const ctx = offscreen.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D context unavailable');

      const stream = offscreen.captureStream(30);
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : 'video/webm';
      const recorder = new MediaRecorder(stream, { mimeType });
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };

      const donePromise = new Promise<Blob>((resolve) => {
        recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
      });

      vid.currentTime = start;
      await new Promise<void>((resolve) => {
        const onSeeked = () => {
          vid.removeEventListener('seeked', onSeeked);
          resolve();
        };
        vid.addEventListener('seeked', onSeeked);
      });

      recorder.start();
      await vid.play();

      let raf = 0;
      const drawLoop = () => {
        ctx.drawImage(vid, 0, 0, offscreen.width, offscreen.height);
        if (vid.currentTime >= end || vid.ended) {
          vid.pause();
          if (recorder.state !== 'inactive') recorder.stop();
          return;
        }
        raf = window.requestAnimationFrame(drawLoop);
      };
      raf = window.requestAnimationFrame(drawLoop);

      const blob = await donePromise;
      window.cancelAnimationFrame(raf);

      // Download file immediately
      const dlUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = dlUrl;
      a.download = `${sourceName.replace(/[^a-zA-Z0-9_-]/g, '_')}_trim.webm`;
      a.click();
      URL.revokeObjectURL(dlUrl);

      // Stage to canvas if reasonably sized (< 3MB)
      if (blob.size < 3 * 1024 * 1024) {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string') {
            onStageTrimmedClipToCanvas({
              title: `${sourceName} (${start.toFixed(1)}-${end.toFixed(1)}s)`,
              dataUrl: reader.result,
            });
          }
        };
        reader.readAsDataURL(blob);
      }

      setStatusNote(`Exported ${(blob.size / 1024).toFixed(0)} KB trimmed WebM clip.`);
    } catch (err: any) {
      setStatusNote(err?.message || 'Unable to transcode cross-origin media; load a local file or same-origin video.');
    } finally {
      setProcessing(false);
    }
  };

  const mutedCls = darkMode ? 'text-neutral-400' : 'text-neutral-500';
  const inputCls = darkMode
    ? 'border-white/12 bg-white/[0.04] text-neutral-100'
    : 'border-black/12 bg-white text-[#141715]';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-[12.5px] font-semibold flex items-center gap-1.5">
            <Film className="w-4 h-4 text-[#2E6F4E]" /> Browser Media Trimmer &amp; Keyframe Capture
          </div>
          <div className={`text-[11px] mt-0.5 ${mutedCls}`}>
            Process local MP4, WebM, or MOV files directly in-browser without desktop FFmpeg.
          </div>
        </div>
        <div>
          <input ref={fileRef} type="file" accept="video/*" className="hidden" onChange={handleUploadFile} />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11.5px] font-medium ${
              darkMode ? 'border-white/12 bg-white/[0.03] hover:bg-white/[0.08]' : 'border-black/12 bg-white hover:bg-black/[0.04]'
            }`}
          >
            <Upload className="w-3.5 h-3.5" /> Load Local Video
          </button>
        </div>
      </div>

      {videoNodes.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {videoNodes.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => {
                setSelectedSourceUrl(n.mediaUrl || '');
                setSourceName(n.title);
              }}
              className={`rounded border px-2 py-0.5 text-[10.5px] ${
                selectedSourceUrl === n.mediaUrl
                  ? 'border-[#2E6F4E] bg-[#2E6F4E]/15 text-[#2E6F4E] dark:text-emerald-300 font-medium'
                  : 'border-black/10 dark:border-white/15'
              }`}
            >
              {n.title}
            </button>
          ))}
        </div>
      )}

      {selectedSourceUrl ? (
        <div className="space-y-2.5">
          <video
            ref={videoRef}
            src={selectedSourceUrl}
            controls
            aria-label={sourceName || 'Media preview video'}
            title={sourceName || 'Media preview video'}
            crossOrigin="anonymous"
            onLoadedMetadata={(e) => {
              const d = e.currentTarget.duration || 0;
              setDurationSec(d);
              setTrimStart(0);
              setTrimEnd(Number(d.toFixed(1)));
            }}
            onTimeUpdate={(e) => setCurrentTimeSec(e.currentTarget.currentTime)}
            className="max-h-56 w-full rounded-lg border border-black/10 dark:border-white/10 bg-black"
          >
            Your browser does not support embedded video playback.
          </video>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px]">
            <label className="space-y-1 block">
              <span className={mutedCls}>Trim Start (sec)</span>
              <input
                type="number"
                min={0}
                max={Math.max(0, trimEnd - 0.2)}
                step={0.1}
                value={trimStart}
                onChange={(e) => setTrimStart(Number(e.target.value))}
                className={`w-full rounded border px-2 py-1 font-mono tabular-nums ${inputCls}`}
              />
            </label>
            <label className="space-y-1 block">
              <span className={mutedCls}>Trim End (sec)</span>
              <input
                type="number"
                min={Math.min(durationSec, trimStart + 0.2)}
                max={durationSec || 600}
                step={0.1}
                value={trimEnd}
                onChange={(e) => setTrimEnd(Number(e.target.value))}
                className={`w-full rounded border px-2 py-1 font-mono tabular-nums ${inputCls}`}
              />
            </label>
            <div className="flex flex-col justify-end font-mono text-[10.5px] tabular-nums">
              <span>Playhead: {currentTimeSec.toFixed(1)}s / {durationSec.toFixed(1)}s</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCaptureKeyframe}
              disabled={processing}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#2E6F4E]/40 bg-[#2E6F4E]/10 px-3 py-1.5 text-[11px] font-medium text-[#2E6F4E] dark:text-emerald-300 hover:bg-[#2E6F4E]/20"
            >
              <Camera className="w-3.5 h-3.5" /> Capture Keyframe to Canvas
            </button>
            <button
              type="button"
              onClick={handleExportTrimmedWebm}
              disabled={processing}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#2E6F4E] px-3 py-1.5 text-[11px] font-medium text-white hover:bg-[#24593E] disabled:opacity-50"
            >
              {processing ? <Scissors className="w-3.5 h-3.5 animate-pulse" /> : <Download className="w-3.5 h-3.5" />}
              {processing ? 'Trimming Clip...' : 'Export Trimmed WebM'}
            </button>
          </div>
        </div>
      ) : (
        <div className={`rounded-lg border border-dashed border-black/15 dark:border-white/15 p-5 text-center text-xs ${mutedCls}`}>
          Load any local MP4/WebM/MOV clip above to trim segments or extract frames onto the JottingLabs canvas.
        </div>
      )}

      {statusNote && (
        <div className="rounded border border-emerald-600/30 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] text-[#2E6F4E] dark:text-emerald-300">
          {statusNote}
        </div>
      )}
    </div>
  );
};
