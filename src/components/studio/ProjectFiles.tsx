import {useState,useEffect} from 'react';
import {applyEdits,boardFiles,runWires,type DiskFile} from '../../lib/boardFiles';
import type {StudioProject,StudioCanvasNode} from '../../types/studio';

type Folder={token:string,root:string,files:DiskFile[],apps:string[]};
type Desktop={
 labsFolder:(files:DiskFile[]|null)=>Promise<Folder|null>;
 labsRefresh:(token:string,editor?:string)=>Promise<DiskFile[]>;
 labsApps:()=>Promise<string[]>;
};
export default function ProjectFiles({project,change,open}:{project:StudioProject,change:(n:StudioCanvasNode[])=>void,open?:(p:StudioProject)=>void}){
 const api=(window as unknown as {jottingDesktop?:Desktop}).jottingDesktop;
 const [folder,pair]=useState<Folder>();
 const [apps,detect]=useState<string[]>([]);
 const [message,tell]=useState('');
 const [busy,work]=useState(false);
 useEffect(()=>{api?.labsApps?.().then(detect).catch(e=>tell(String(e)))},[]);
 async function perform(job:()=>Promise<string>){
   work(true);
   try{tell(await job())}catch(e){tell(String(e))}finally{work(false)}
 }
 async function choose(save:boolean){
   const next=await api!.labsFolder(save?boardFiles(project):null);
   if(!next)return 'Cancelled';
   if(!save){
     const p=JSON.parse(next.files.find(f=>f.name==='project.json')!.body);
     if(p.id!==project.id&&!open)throw Error('Choose a revision of this project.');
     if(open){
       if(!Array.isArray(p.nodes)||!Array.isArray(p.edges)||typeof p.title!=='string'||!p.nodes.every(n=>typeof n.title==='string'&&typeof n.id==='string'&&n.projectId===p.id))throw Error('Invalid board.');
       if(!confirm('Open this saved board? Save any current work first.'))return 'Cancelled';
       open(p);
     }
   }
   pair(next);detect(next.apps);
   return save?'Revision verified · '+next.files.length+' files':'Folder linked. Check external edits to import changes.';
 }
 return <div className="flex flex-wrap items-center gap-2 px-3 py-1 text-xs border-b border-current/10">
   {project.nodes.some(n=>n.id==='node-brief-card')&&<strong>Example board · sample assets and timings</strong>}
   <button disabled={busy} onClick={()=>perform(async()=>{
     const now=performance.now();
     const result=runWires(project);
     const ms=performance.now()-now;
     if(!confirm('Combine incoming text in wire order and overwrite destination documents, notes or HTML?'))return 'Cancelled';
     change(result);return 'Built '+new Set(project.edges.map(e=>e.toNodeId)).size+' targets in '+ms.toFixed(2)+' ms';
   })}>Run text wires</button>
   {api?.labsFolder&&<>
     <button disabled={busy} onClick={()=>perform(()=>choose(true))}>Save new revision</button>
     <button disabled={busy} onClick={()=>perform(()=>choose(false))}>{open?'Open revision':'Link revision'}</button>
     <details className="relative"><summary>Mac apps ({apps.length} detected)</summary>
       <div className="absolute z-[100] bg-white text-black p-3 rounded shadow w-64">{apps.join(', ')||'No supported apps found in standard folders.'}
       <p>Detection alone does not grant control. Save a revision to edit files.</p>
       {folder&&apps.filter(a=>['Visual Studio Code','TextEdit','Zed','Sublime Text'].includes(a)).map(a=><button className="block underline" key={a} onClick={()=>perform(async()=>{await api.labsRefresh(folder.token,a);return 'Check external edits after saving.'})}>Choose file for {a}</button>)}</div>
     </details>
     {folder&&<>
       <button title={folder.root} onClick={()=>perform(async()=>{await api.labsRefresh(folder.token,'Finder');return folder.root})}>Finder</button>
       <button disabled={busy} onClick={()=>perform(async()=>{
         const files=await api.labsRefresh(folder.token);
         const nodes=applyEdits(project,files);
         const names=nodes.filter((n,i)=>JSON.stringify(n)!==JSON.stringify(project.nodes[i])).map(n=>n.title);
         if(!names.length)return 'No external changes';
         if(!confirm('Import edits to '+names.join(', ')+' into this board?'))return 'Cancelled';
         change(nodes);return 'Imported '+names.length+' edits. Save a revision before continuing.';
       })}>Check external edits</button>
     </>}
   </>}
   <span role="status" className="truncate max-w-xl" title={message}>{message}</span>
 </div>
}
