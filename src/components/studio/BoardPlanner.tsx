import {useEffect,useRef,useState} from 'react';
import {compileDraft} from '../../lib/boardFiles';
import type {StudioProject} from '../../types/studio';

export default function BoardPlanner({project,apply}:{project:StudioProject;apply:(p:StudioProject)=>void}){
 const [brief,write]=useState('');
 const [model,choose]=useState('');
 const [draft,preview]=useState<string[]>([]);
 const [busy,work]=useState(false);
 const [error,tell]=useState('');
 const controller=useRef<AbortController>(null);
 useEffect(()=>()=>controller.current?.abort(),[]);
 async function plan(){
   const ctrl=controller.current=new AbortController();
   const timer=setTimeout(()=>ctrl.abort(),90000);
   tell('');work(true);
   try{
     const response=await fetch('http://127.0.0.1:11434/api/generate',{
       method:'POST',credentials:'omit',redirect:'error',signal:ctrl.signal,
       headers:{'Content-Type':'application/json'},body:JSON.stringify({
         model:model.trim(),stream:false,format:{type:'object',properties:{sections:{type:'array',items:{type:'string'}}},required:['sections']},
         prompt:'Plan a one-page product site. Write up to eight short plain text sections in reading order for this brief: '+brief
       })
     });
     if(!response.ok)throw Error('Ollama returned '+response.status);
     const result=JSON.parse((await response.json()).response);
     compileDraft(project,result);
     preview(result.sections);
   }catch(e){tell(String(e)+' · Board unchanged. Check Ollama, the allowed origin and the model, then retry.')}
   finally{clearTimeout(timer);work(false)}
 }
 return <details className="relative"><summary>AI page plan</summary>
   <section className="absolute z-50 right-0 bg-white shadow-xl rounded-xl grid gap-2 w-80 p-4 max-h-[65vh] overflow-auto">
     <p>Only this brief goes to Ollama on this Mac. Choose an installed local model.</p>
     <input className="border p-2" placeholder="Ollama model name" value={model} disabled={busy} onChange={e=>choose(e.target.value)}/>
     <textarea className="border p-2" placeholder="What are you building?" maxLength={3000} value={brief} disabled={busy} onChange={e=>write(e.target.value)}/>
     {busy?<button onClick={()=>controller.current?.abort()}>Cancel</button>:<button disabled={!model.trim()||!brief.trim()} onClick={plan}>Draft sections</button>}
     {error&&<p role="alert">{error}</p>}
     {draft.map((s,i)=><textarea key={i} className="border p-2" aria-label={'Section '+(i+1)} value={s} onChange={e=>preview(draft.map((v,j)=>i===j?e.target.value:v))}/>)}
     {!!draft.length&&<button disabled={busy} onClick={()=>{
       try{apply(compileDraft(project,{sections:draft}));preview([]);tell('')}
       catch(e){tell(String(e))}
     }}>Add sections and build HTML</button>}
   </section>
 </details>
}
