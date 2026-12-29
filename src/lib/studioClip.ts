export function trimRange(start:number,end:number,duration:number) {
  if (![start,end,duration].every(Number.isFinite) || start < 0 || end <= start ||
      end > duration + 0.05 || duration <= start) throw Error('Choose a start and end within this video.');
  return {start,end:Math.min(duration,end)};
}

// Real-time encoding. The caller owns all downloads and canvas updates.
export async function recordClip(video: HTMLVideoElement, from: number, to: number, signal: AbortSignal) {
  const {start,end}=trimRange(from,to,video.duration);
  const mime=['video/webm;codecs=vp9,opus','video/webm','video/mp4'].find(t=>MediaRecorder.isTypeSupported(t));
  if (!mime) throw Error('This browser has no supported recorder codec.');
  const canvas=document.createElement('canvas');
  const scale=Math.min(1,1280/Math.max(video.videoWidth,video.videoHeight));
  canvas.width=Math.max(2,2*Math.round(video.videoWidth*scale/2));
  canvas.height=Math.max(2,2*Math.round(video.videoHeight*scale/2));
  const ctx=canvas.getContext('2d');
  if(!ctx) throw Error('Video canvas unavailable.');
  const draw=()=>ctx.drawImage(video,0,0,canvas.width,canvas.height);
  const stream=canvas.captureStream(30);
  let source:MediaStream|undefined, recorder:MediaRecorder|undefined;
  let frame=0;
  const speed=video.playbackRate;
  const parts:Blob[]=[];
  const listeners=new AbortController();
  const opts={signal:listeners.signal};
  let timeout=0;
  try {
    signal.throwIfAborted();
    video.pause();
    video.playbackRate=1;
    return await new Promise<{blob:Blob;extension:string;audio:boolean}>((resolve,reject)=>{
      const fail=(message:string)=>reject(Error(message));
      signal.addEventListener('abort',()=>fail('Export cancelled.'),opts);
      video.addEventListener('error',()=>fail('Could not decode the clip.'),opts);
      timeout=window.setTimeout(()=>fail('Video export timed out.'),15000+(end-start)*1500);
      const begin=()=>{
        try {
          draw();
          source=(video as HTMLVideoElement & {captureStream?:()=>MediaStream}).captureStream?.();
          source?.getAudioTracks().forEach(track=>stream.addTrack(track));
          const audio=stream.getAudioTracks().length>0;
          const encoder=new MediaRecorder(stream,{mimeType:mime});
          recorder=encoder;
          encoder.ondataavailable=e=>{if(e.data.size) parts.push(e.data)};
          encoder.onerror=()=>fail('Video encoding failed.');
          encoder.onstop=()=>{
            if(!parts.length || video.currentTime < end-0.1) return fail('Recording stopped before the cut was complete.');
            resolve({blob:new Blob(parts,{type:mime.split(';')[0]}),extension:mime.includes('mp4')?'mp4':'webm',audio});
          };
          const tick=()=>{
            try {
              if(encoder.state==='inactive') return;
              draw();
              if(video.ended || video.currentTime>=end) encoder.stop();
              else frame=requestAnimationFrame(tick);
            } catch(error){reject(error)}
          };
          encoder.start(1000);
          video.play().then(tick,reject);
        } catch(error){reject(error)}
      };
      if(!video.seeking && Math.abs(video.currentTime-start)<0.001) begin();
      else {
        video.addEventListener('seeked',begin,{...opts,once:true});
        video.currentTime=start;
      }
    });
  } finally {
    listeners.abort();
    clearTimeout(timeout);
    cancelAnimationFrame(frame);
    if(recorder && recorder.state!=='inactive') recorder.stop();
    stream.getTracks().forEach(t=>t.stop());
    source?.getTracks().forEach(t=>t.stop());
    video.pause();
    video.playbackRate=speed;
  }
}
