import {useEffect,useRef,useState} from 'react';
import type {Project} from '../lib/labsProject';
import {paint,encode} from '../lib/launchFilm';

export default function LaunchFilm({project:p,active}:{project:Project;active:boolean}){
 const canvas=useRef<HTMLCanvasElement>(null);
 const controller=useRef<AbortController>(null);
 const [portrait,orient]=useState(true);
 const [seconds,time]=useState(3);
 const [scene,choose]=useState(0);
 const [playing,play]=useState(false);
 const [message,status]=useState('');
 const [busy,work]=useState(false);
 const [result,save]=useState<{url:string;ext:string;version:string}>();
 const version=JSON.stringify([p.name,p.headline,p.action,p.color,portrait,seconds]);
 const missing=[p.name,p.headline,p.action].some(v=>!v.trim());
 const mac=typeof window==='undefined'?null:(window as any).jottingDesktop;
 useEffect(()=>()=>controller.current?.abort(),[]);
 useEffect(()=>()=>{if(result)URL.revokeObjectURL(result.url)},[result]);
 useEffect(()=>{
   if(!active||!canvas.current)return;
   const first=performance.now();
   let frame=0;
   function draw(){
     const pos=((performance.now()-first)/(seconds*1000))%3;
     paint(canvas.current!,p,portrait,playing?Math.floor(pos):scene,playing?pos%1:.65);
     if(playing)frame=requestAnimationFrame(draw);
   }
   draw();
   return ()=>cancelAnimationFrame(frame);
 },[active,playing,scene,p,portrait,seconds,missing]);
 async function render(native:boolean){
   play(false);work(true);status('');
   try{
     if(native){
       const cards=[0,1,2].map(i=>{
         const c=document.createElement('canvas');paint(c,p,portrait,i,.65);
         return c.toDataURL('image/png');
       });
       const file=await mac.labsResolveKit({cards,portrait,seconds});
       status(file?'Saved '+file+'. In Resolve, import this timeline. Keep its PNGs in place.':'Cancelled');
     }else{
       const ctrl=controller.current=new AbortController();
       const video=await encode(p,portrait,seconds,ctrl.signal,r=>status('Rendering '+Math.round(r*100)+'%'));
       save({url:URL.createObjectURL(video),ext:video.type.includes('mp4')?'mp4':'webm',version});
       status('Recorded '+video.size.toLocaleString()+' bytes. Play the result below before sharing.');
     }
   }catch(e){status(String(e))}finally{work(false);controller.current=null}
 }
 return <section>
   <h2>Launch film</h2>
   <p>Three animated titles from your product name, headline and calculator button. Silent, rendered on this device.</p>
   {missing?<p>Fill in those three fields to preview your film.</p>:<>
     <canvas ref={canvas} aria-label="Launch film preview" style={{display:'block',maxWidth:'100%',maxHeight:'46vh',margin:'12px auto'}}/>
     <fieldset disabled={busy}><div className="labRow">
       {['Opening','Headline','Action'].map((s,i)=><button key={s} aria-pressed={scene===i&&!playing} onClick={()=>{play(false);choose(i)}}>{s}</button>)}
       <button onClick={()=>play(!playing)}>{playing?'Stop':'Preview'}</button>
       <select aria-label="Film size" value={portrait?'9:16':'16:9'} onChange={e=>orient(e.target.value==='9:16')}><option>9:16</option><option>16:9</option></select>
       <select aria-label="Seconds per title" value={seconds} onChange={e=>time(Number(e.target.value))}>{[2,3,4,5].map(n=><option key={n} value={n}>{n}s per title</option>)}</select>
       <button className="primary" onClick={()=>render(false)}>Render {seconds*3}s</button>
       {mac?.labsResolveKit&&<button onClick={()=>render(true)}>Save Resolve timeline</button>}
     </div></fieldset>
     {mac?.labsResolveKit&&<p>Timeline export uses three still PNGs with editable durations. Use the video render for motion.</p>}
   </>}
   {busy&&controller.current&&<button onClick={()=>controller.current?.abort()}>Cancel</button>}
   <p role="status">{message}</p>
   {result&&<article>{version!==result.version&&<p>Earlier render. Your design has changed.</p>}<video controls playsInline src={result.url}/><a href={result.url} download={'launch.'+result.ext}>Download launch.{result.ext}</a></article>}
 </section>;
}
