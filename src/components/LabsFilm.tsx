import {useEffect,useRef,useState} from 'react';
import {cutList,relinkCuts,renderTimeline,timelineLength,type Shot} from '../lib/labsTimeline';

function useFileUrl(file?:Blob){
  const [url,setUrl]=useState('');
  useEffect(()=>{
    if(!file){setUrl('');return}
    const next=URL.createObjectURL(file);
    setUrl(next);
    return ()=>URL.revokeObjectURL(next);
  },[file]);
  return url;
}
function Source({shot,update}:{shot:Shot;update:(s:Partial<Shot>)=>void}){
  const url=useFileUrl(shot.file);
  return <video src={url||undefined} controls playsInline preload="metadata"
    onLoadedMetadata={e=>{const duration=e.currentTarget.duration;if(!shot.duration)update({duration,end:duration})}}
    onError={()=>update({duration:-1})}/>;
}
export default function LabsFilm({color}:{color:string}){
  const [shots,set]=useState<(Shot & {id:string})[]>([]);
  const [portrait,orient]=useState(false);
  const [result,save]=useState<Blob>();
  const [metrics,measure]=useState('');
  const [error,report]=useState('');
  const [progress,track]=useState<number>();
  useEffect(()=>{
    if(!shots.length)return;
    const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=true};
    window.addEventListener('beforeunload',warn);
    return ()=>window.removeEventListener('beforeunload',warn);
  },[shots.length]);
  const controller=useRef<AbortController>(null);
  useEffect(()=>()=>controller.current?.abort(),[]);
  const url=useFileUrl(result);
  let duration=0,issue='';
  try{duration=timelineLength(shots)}catch(err){issue=String(err)}
  async function record(){
    controller.current=new AbortController();
    report('');track(0);
    try{
      const t=performance.now();
      const video=await renderTimeline(shots,color,portrait,controller.current.signal,track);
      save(video);measure(((performance.now()-t)/1000).toFixed(2)+'s encoding · '+video.size.toLocaleString()+' bytes · '+video.type);
    }
    catch(err){report(String(err))}
    finally{track(undefined)}
  }
  return <section>
    <h2>Cut a teaser</h2>
    <p>Clips stay in this tab. Download the render before leaving. Audio comes from the source clips. Keep this tab visible while recording.</p>
    <fieldset disabled={progress!==undefined}>
      <label>Add local footage<input type="file" accept="video/*" multiple onChange={e=>{
        const files=Array.from(e.target.files||[]);
        e.target.value='';
        if(shots.length+files.length>12){report('Choose up to 12 clips.');return}
        report('');
        set([...shots,...files.map(file=>({file,id:crypto.randomUUID(),start:0,end:0,duration:0,caption:''}))]);
      }}/></label>
      <details><summary>Save or restore your edit</summary>
        <p>Save the cuts and captions separately. To restore them, add the same footage, then open cuts.json. Matching uses file names and sizes. Review each clip before rendering.</p>
        <button disabled={!!issue} onClick={()=>{
          const a=document.createElement('a');
          a.href=URL.createObjectURL(new Blob([cutList(shots)],{type:'application/json'}));
          a.download='cuts.json';a.click();
          setTimeout(()=>URL.revokeObjectURL(a.href),30000);
        }}>Save cuts</button>
        <label>Restore cuts (replaces sequence)<input type="file" accept=".json" onChange={async e=>{
          const file=e.target.files?.[0];e.target.value='';
          if(!file)return;
          try{
            if(file.size>64000)throw Error('Cut list too large.');
            const next=relinkCuts(await file.text(),shots);
            set(next.map(s=>({...s,id:crypto.randomUUID()})));report('');
          }catch(err){report(String(err))}
        }}/></label>
      </details>
      {shots.map((shot,i)=>{
        const update=(changes:Partial<Shot>)=>set(old=>old.map(s=>s.id===shot.id?{...s,...changes}:s));
        return <article key={shot.id}>
          <strong>{i+1} / {shot.file.name}</strong>
          <Source shot={shot} update={update}/>
          {shot.duration<0?<p role="alert">Cannot read this file. Remove it and try another codec.</p>:null}
          <div className="labRow">
            {(['start','end'] as const).map(k=><label key={k}>{k} (seconds)
              <input type="number" step="any" min={0} max={shot.duration} value={shot[k]} onChange={e=>update({[k]:Number(e.target.value)})}/>
            </label>)}
          </div>
          <label>Caption<input maxLength={60} value={shot.caption} onChange={e=>update({caption:e.target.value})}/></label>
          <div className="labRow">
            <button disabled={!i} onClick={()=>{const next=shots.slice();next.splice(i,1);next.splice(i-1,0,shot);set(next)}}>Move earlier</button>
            <button onClick={()=>set(shots.filter(s=>s.id!==shot.id))}>Remove clip</button>
          </div>
        </article>
      })}
      <div className="labRow">
        <select aria-label="Aspect ratio" value={portrait?'9:16':'16:9'} onChange={e=>orient(e.target.value==='9:16')}><option>16:9</option><option>9:16</option></select>
        <button className="primary" disabled={!!issue} onClick={record}>Render {duration.toFixed(1)}s</button>
      </div>
      {issue&&shots.length>0&&<p>{issue}</p>}
    </fieldset>
    {progress!==undefined&&<><progress value={progress} max={1}/><button onClick={()=>controller.current?.abort()}>Cancel render</button></>}
    {error&&<p role="alert">{error}</p>}
    {url&&result&&<article><h3>Last render</h3><p>{metrics}</p><video controls playsInline src={url}/><a download={'teaser.'+(result.type.includes('mp4')?'mp4':'webm')} href={url}>Download video</a></article>}
  </section>;
}
