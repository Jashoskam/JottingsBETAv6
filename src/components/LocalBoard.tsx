import BoardPlanner from './studio/BoardPlanner';
import {useEffect,useRef,useState} from 'react';
import {InfiniteCanvasBoard} from './studio/InfiniteCanvasBoard';
import type {CanvasToolMode} from './studio/StudioTopBar';
import ProjectFiles from './studio/ProjectFiles';
import {createFallbackStarterProject} from '../lib/studioShowcaseData';
import {body,textPatch} from '../lib/boardFiles';
import type {StudioCanvasNode,StudioProject} from '../types/studio';

function blank(){
 return {...createFallbackStarterProject(),id:crypto.randomUUID()};
}
export default function LocalBoard(){
 const [p,set]=useState<StudioProject>(blank);
 const [past,history]=useState<StudioProject[]>([]);
 const [future,redo]=useState<StudioProject[]>([]);
 const [ids,select]=useState<string[]>([]);
 const [mode,tool]=useState<CanvasToolMode>('select');
 const [zoom,scale]=useState(1);
 const [pan,move]=useState({x:0,y:0});
 const [search,find]=useState(false);
 const [editing,edit]=useState<StudioCanvasNode>();
 const [value,type]=useState('');
 const [status,tell]=useState('');
 const ref=useRef<HTMLDivElement>(null);
 const start=useRef<StudioProject|null>(null);
 useEffect(()=>{
   if(!p.nodes.length)return;
   const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=true};
   window.addEventListener('beforeunload',warn);
   return ()=>window.removeEventListener('beforeunload',warn);
 },[p.nodes.length]);
 function change(patch:Partial<StudioProject>,record=true){
   if(record){
     const before=start.current||p;history(old=>[...old.slice(-19),before]);
     start.current=null;redo([]);
   }else start.current??=p;
   set(prev=>({...prev,...patch,updatedAt:new Date().toISOString()}));
 }
 function inspect(node:StudioCanvasNode){edit(node);type(body(node));tell('')}
 function add(kind:StudioCanvasNode['kind'],x?:number,y?:number){
   if(!['note','document','sheet','code','html','frame','svg'].includes(kind)){
     tell('This local board supports text, tables, HTML, SVG source and frames. For video use Film in Local studio.');return;
   }
   const id=crypto.randomUUID(),now=new Date().toISOString();
   const node:StudioCanvasNode={id,kind,projectId:p.id,title:kind+' '+(p.nodes.length+1),content:'',
     x:x??(70-pan.x)/zoom+28*(p.nodes.length%9),y:y??(65-pan.y)/zoom+28*(p.nodes.length%9),
     width:340,height:220,zIndex:p.nodes.length+1,sourceApplication:'JottingLabs',
     sheetData:kind==='sheet'?[['','']]:undefined,createdAt:now,updatedAt:now};
   change({nodes:[...p.nodes,node]});select([id]);if(kind!=='frame')inspect(node);
 }
 function load(project:StudioProject){
   set(project);history([]);redo([]);select([]);edit(undefined);start.current=null;move({x:0,y:0});scale(1);
 }
 function undoStep(){if(past.length){redo([p,...future]);set(past.at(-1)!);history(past.slice(0,-1))}}
 function redoStep(){if(future.length){history([...past,p]);set(future[0]);redo(future.slice(1))}}
 const selected=p.nodes.find(n=>n.id===ids[0]);
 return <main className="fixed inset-0 flex flex-col bg-stone-50 text-stone-900 text-sm">
   <div className="flex items-center gap-3 flex-wrap p-3 border-b border-black/10">
     <a href="/labs">← Local studio</a>
     <input className="font-semibold bg-white rounded p-1" aria-label="Project title" value={p.title} onChange={e=>change({title:e.target.value})}/>
     <button onClick={()=>{if(!p.nodes.length||confirm('Start a new board? Save the current revision first.'))load(blank())}}>New</button>
     {(['select','hand','wire'] as const).map(m=><button className={mode===m?'rounded bg-green-900 text-white px-3 py-1':''} key={m} onClick={()=>tool(m)}>{m}</button>)}
     <button onClick={()=>add('html')}>+ HTML</button>
     <button disabled={!selected} onClick={()=>inspect(selected!)}>Edit</button>
     <button onClick={undoStep} disabled={!past.length}>Undo</button>
     <button onClick={redoStep} disabled={!future.length}>Redo</button>
     <button onClick={()=>find(true)}>Find</button>
     <BoardPlanner key={p.id} project={p} apply={next=>{
       change(next);const target=next.nodes.at(-1)!;select([target.id]);move({x:30,y:40-target.y*zoom});inspect(target);
     }}/>
     <span>Local · save revisions manually</span>
   </div>
   <ProjectFiles project={p} open={load} change={nodes=>change({nodes})}/>
   {status&&<p role="alert">{status}</p>}
   <InfiniteCanvasBoard localTextOnly boardRef={ref} nodes={p.nodes} edges={p.edges} selectedIds={ids} onSelectIds={select}
    onChangeNodes={(nodes,record)=>change({nodes,edges:p.edges.filter(e=>nodes.some(n=>n.id===e.fromNodeId)&&nodes.some(n=>n.id===e.toNodeId))},record??true)}
    onChangeEdges={edges=>change({edges})} onAddNode={add} onInspectNode={inspect}
    onSendAnnotationToAssistant={()=>tell('Agent annotations require developer Studio.')}
    onUndo={undoStep} onRedo={redoStep} toolMode={mode} onChangeToolMode={tool}
    zoom={zoom} pan={pan} onChangeZoom={scale} onChangePan={move}
    onFitToScreen={()=>{scale(1);move({x:0,y:0})}} searchOpen={search} onCloseSearch={()=>find(false)} darkMode={false} peers={[]}/>
   {editing&&<div role="dialog" aria-label="Edit asset" className="fixed inset-0 z-[9999] bg-black/40 grid place-items-center" onKeyDown={e=>e.stopPropagation()}>
     <div className="bg-white p-5 rounded-xl grid gap-3 w-[min(94vw,850px)] max-h-[92vh] overflow-auto">
       <input className="border p-2" aria-label="Asset title" value={editing.title} onChange={e=>edit({...editing,title:e.target.value})}/>
       <textarea autoFocus aria-label="Source" className="border p-3 h-52 font-mono" value={value} onChange={e=>type(e.target.value)}/>
       {editing.kind==='html'&&<iframe title="Static preview" className="w-full border h-52" sandbox="" srcDoc={'<meta http-equiv="Content-Security-Policy" content="default-src \'none\';style-src \'unsafe-inline\';img-src data:">'+value}/>}
       <div className="flex gap-4"><button onClick={()=>{
          try{
            const next=editing.kind==='frame'?editing:textPatch(editing,value);
            change({nodes:p.nodes.map(n=>n.id===editing.id?next:n)});edit(undefined);
          }catch(e){tell(String(e))}
       }}>Apply</button><button onClick={()=>edit(undefined)}>Close</button>
       {editing.kind==='html'&&<button onClick={()=>{
         const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([value],{type:'text/html'}));
         a.download='index.html';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
       }}>Export index.html</button>}</div>
       {status&&<p>{status}</p>}
     </div>
   </div>}
 </main>
}
