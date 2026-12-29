import { trimRange } from './studioClip';
import { palette } from './labsProject';

export type Shot={file:File,start:number,end:number,duration:number,caption:string};
export function timelineLength(shots:Shot[]){
  if(!shots.length || shots.length>12) throw Error('Choose 1–12 clips.');
  const length=shots.reduce((total,s)=>{
    const {start,end}=trimRange(s.start,s.end,s.duration);
    if(end-start<.25) throw Error('Each cut must last at least a quarter second.');
    return total+(end-start);
  },0);
  if(length>180) throw Error('Trim the sequence to three minutes or less.');
  return length;
}

export async function renderTimeline(shots:Shot[],color:string,portrait:boolean,signal:AbortSignal,progress:(n:number)=>void){
  const seconds=timelineLength(shots);
  if(!window.MediaRecorder || !window.AudioContext) throw Error('Recording unavailable. Try desktop Chrome.');
  const mimeType=['video/webm;codecs=vp8,opus','video/webm','video/mp4'].find(m=>MediaRecorder.isTypeSupported(m));
  if(!mimeType) throw Error('No supported video encoder.');
  const canvas=document.createElement('canvas');
  const w=canvas.width=portrait?720:1280,h=canvas.height=portrait?1280:720;
  const ctx=canvas.getContext('2d');
  if(!ctx || !canvas.captureStream) throw Error('Canvas recording unavailable.');
  const audio=new AudioContext();
  const stream=canvas.captureStream(30);
  const videos:HTMLVideoElement[]=[];
  const parts:Blob[]=[];
  const cleanup=new AbortController();
  const opts={signal:cleanup.signal};
  let frame=0,timeout=0,rec:MediaRecorder|undefined;
  try{
    signal.throwIfAborted();
    const bus=audio.createMediaStreamDestination();
    stream.addTrack(bus.stream.getAudioTracks()[0]);
    const resume=audio.resume();
    const encoder=rec=new MediaRecorder(stream,{mimeType,videoBitsPerSecond:4500000});
    return await new Promise<Blob>((resolve,reject)=>{
      const fail=(message:string)=>reject(Error(message));
      timeout=window.setTimeout(()=>fail('Export timed out. Check your source clips.'),30000+seconds*1600);
      signal.addEventListener('abort',()=>fail('Export cancelled.'),opts);
      document.addEventListener('visibilitychange',()=>{if(document.hidden) fail('Keep this tab visible during export.')},opts);
      encoder.onerror=()=>fail('Video encoding failed.');
      encoder.ondataavailable=e=>{if(e.data.size)parts.push(e.data)};
      let done=0;
      encoder.onstop=()=>done===shots.length && parts.length
        ?resolve(new Blob(parts,{type:encoder.mimeType||mimeType})):fail('Recording interrupted.');
      const ready=shots.map(s=>new Promise<void>((loaded,failed)=>{
        const video=document.createElement('video');
        videos.push(video);
        video.playsInline=true;
        video.preload='auto';
        video.onerror=()=>failed(Error('Cannot decode '+s.file.name));
        audio.createMediaElementSource(video).connect(bus);
        video.onloadeddata=()=>{
          if(s.start===0) loaded();
          else {video.onseeked=()=>loaded();video.currentTime=s.start}
        };
        video.src=URL.createObjectURL(s.file);
      }));
      Promise.all([...ready,resume]).then(()=>{
        if(opts.signal.aborted)return;
        let elapsed=0;
        function play(){
          const video=videos[done],shot=shots[done];
          function draw(){
            if(opts.signal.aborted)return;
            try{
              const scale=Math.min(w/video.videoWidth,h/video.videoHeight);
              const width=video.videoWidth*scale,height=video.videoHeight*scale;
              ctx.fillStyle='#000';
              ctx.fillRect(0,0,w,h);
              ctx.drawImage(video,(w-width)/2,(h-height)/2,width,height);
              if(shot.caption.trim()){
                ctx.fillStyle=color;
                ctx.fillRect(32,h-112,w-64,78);
                ctx.fillStyle=palette(color).ink;
                ctx.font='bold 36px system-ui';
                ctx.fillText(shot.caption,56,h-60,w-112);
              }
              progress(Math.min(1,(elapsed+video.currentTime-shot.start)/seconds));
              if(video.currentTime>=shot.end || video.ended){
                video.pause();
                elapsed+=shot.end-shot.start;
                if(++done===shots.length) encoder.stop();
                else play();
              }else frame=requestAnimationFrame(draw);
            }catch(error){reject(error)}
          }
          video.play().then(()=>{if(!opts.signal.aborted){if(!done)encoder.start(1000);draw()}}).catch(reject);
        }
        play();
      }).catch(reject);
    });
  }finally{
    cleanup.abort();
    clearTimeout(timeout);
    cancelAnimationFrame(frame);
    if(rec && rec.state!=='inactive')rec.stop();
    stream.getTracks().forEach(track=>track.stop());
    for(const v of videos){
      v.pause();
      URL.revokeObjectURL(v.src);
      v.removeAttribute('src');
      v.load();
    }
    void audio.close();
  }
}

export function cutList(shots:Shot[]){
  timelineLength(shots);
  return JSON.stringify(shots.map(({file,start,end,caption})=>({
    name:file.name,size:file.size,start,end,caption
  })),null,2);
}
export function relinkCuts(text:string,sources:Shot[]):Shot[]{
  const edits=JSON.parse(text);
  if(!Array.isArray(edits)||!edits.length||edits.length>12)throw Error('Invalid cut list.');
  const result=edits.map(edit=>{
    const matches=sources.filter(s=>s.file.name===edit.name&&s.file.size===edit.size);
    if(!matches.length)throw Error('Add the original clip first: '+edit.name);
    if(matches.some(s=>s.file.lastModified!==matches[0].file.lastModified))
      throw Error('Multiple sources have the same name and size. Remove the duplicate.');
    if(typeof edit.caption!=='string'||edit.caption.length>60)throw Error('Invalid caption.');
    return {...matches[0],start:edit.start,end:edit.end,caption:edit.caption};
  });
  timelineLength(result);
  return result;
}
