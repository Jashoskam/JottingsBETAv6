import {campaignBoard} from '../lib/campaignBoard';
import {boardFiles} from '../lib/boardFiles';
import LaunchFilm from './LaunchFilm';
import {useEffect,useRef,useState} from 'react';
import {artwork,blank,handoff,limits,page,palette,problems,readProject,suggest,type Project} from '../lib/labsProject';
import LabsFilm from './LabsFilm';
import './localLabs.css';

function windowSafeDesktop(){return typeof window!=='undefined' && !!(window as any).jottingDesktop?.labsFolder}
function download(name:string,data:Blob|string){
  const a=document.createElement('a');
  a.href=URL.createObjectURL(typeof data==='string'?new Blob([data],{type:'application/json'}):data);
  a.download=name;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}

export default function LocalLabs(){
  const [project,set]=useState<Project>(blank);
  const [tab,show]=useState('Page');
  const [model,choose]=useState('');
  const [proposal,review]=useState<Project>();
  const [pending,busy]=useState(false);
  const [notice,report]=useState('');
  const [history,remember]=useState<{title:string,data:Project}[]>([]);
  const controller=useRef<AbortController>(null);
  useEffect(()=>()=>{
    controller.current?.abort();
  },[]);
  useEffect(()=>{
    if(project===blank)return;
    const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue=true};
    window.addEventListener('beforeunload',warn);
    return ()=>window.removeEventListener('beforeunload',warn);
  },[project]);
  const checks=problems(project);
  const {ink,ratio}=palette(project.color);
  function checkpoint(){
    remember(prev=>[{title:(project.name||'Untitled')+' · '+new Date().toLocaleTimeString(),data:project},...prev].slice(0,30));
  }
  function replace(next:Project){
    if(project!==blank)checkpoint();
    set(next);review(undefined);report('');
  }
  async function saveBoard(){
    try{
      const folder=await (window as any).jottingDesktop.labsFolder(boardFiles(campaignBoard(project)));
      report(folder?'Saved six assets in '+folder.root+'. Open this folder from Project board → Open revision.':'Save cancelled.');
    }catch(e){report(String(e))}
  }
  async function pack(){
    try{
      const files=handoff(project);
      const {default:Zip}=await import('jszip');
      const zip=new Zip();
      Object.entries(files).forEach(([k,v])=>zip.file(k,v));
      download('jottinglabs.zip',await zip.generateAsync({type:'blob'}));
      report('ZIP prepared. Download video separately from Film.');
    }catch(err){report(String(err))}
  }
  async function ask(){
    controller.current=new AbortController();
    busy(true);review(undefined);report('');
    const timer=setTimeout(()=>controller.current?.abort(),90000);
    try{review(await suggest(project,model,controller.current.signal))}
    catch(err){report('No changes made. '+String(err))}
    finally{clearTimeout(timer);busy(false)}
  }
  const field=(k:keyof typeof limits,label:string,multi=false)=>{
    const props={maxLength:limits[k],value:project[k],onChange:(e:{target:{value:string}})=>set({...project,[k]:e.target.value})};
    return <label>{label}{multi?<textarea {...props} rows={4}/>:<input {...props} type={k==='color'?'color':'text'}/>}</label>;
  };
  return <main className="localLabs">
    <header><a href="/">← Jottings</a><strong>JottingLabs</strong>{(windowSafeDesktop())&&<a href="/labs?board">Project board</a>}<small>Local studio</small>
      {windowSafeDesktop()&&<button disabled={!!checks.length} onClick={saveBoard}>Save as board</button>}
      <button onClick={()=>download('project.json',JSON.stringify(project,null,2))}>Save project</button>
      <button className="primary" disabled={!!checks.length} onClick={pack}>Export kit ↓</button>
    </header>
    <div className="labGrid">
      <aside>
        <h2>Creative brief</h2>
        <p>Session only. Save a project file to resume. Video and checkpoints stay in this tab.</p>
        <details><summary>Open project or import notes</summary>
          <input aria-label="Open JSON project or text brief" type="file" accept=".json,.md,.txt" disabled={pending} onChange={async e=>{
            const f=e.target.files?.[0];e.target.value='';
            if(!f)return;
            try{
              if(f.size>100000)throw Error('Use a file under 100 KB.');
              const text=await f.text();
              replace(readProject(/\.json$/i.test(f.name)?JSON.parse(text):{...project,brief:text}));
            }catch(err){report(String(err))}
          }}/>
          <p>Open project.json or import a Markdown or text brief up to 1,800 characters. The Film timeline stays open.</p>
        </details>
        <fieldset disabled={pending}>
          {field('name','Product name')}
          {field('brief','Audience, goal and constraints',true)}
          <details><summary>Draft with Ollama</summary>
            <p>Send only the name and brief to Ollama on this device. Use an installed local model that accepts JSON.</p>
            <label>Model<input value={model} onChange={e=>choose(e.target.value)}/></label>
            <button onClick={ask}>Suggest copy</button>
          </details>
        </fieldset>
        {pending&&<button onClick={()=>controller.current?.abort()}>Cancel draft</button>}
        {proposal&&<article><strong>{proposal.headline}</strong><p>{proposal.copy}</p><p>{proposal.action}</p>
          <button onClick={()=>replace({...project,headline:proposal.headline,copy:proposal.copy,action:proposal.action})}>Apply copy</button>
          <button onClick={()=>review(undefined)}>Discard</button></article>}
        <h2>Brand & offer</h2>
        {field('color','Brand color · '+project.color)}
        {field('headline','Headline')}
        {field('copy','Pitch',true)}
        {field('action','Calculator button')}
        <label>Unit price in ₹<input type="number" min={0} max={100000000} value={project.price} onChange={e=>{
          const price=Number(e.target.value);if(Number.isSafeInteger(price)&&price>=0&&price<=100000000)set({...project,price});
        }}/></label>
        {field('notes','Review notes · included in ZIP',true)}
        <button onClick={checkpoint}>Save checkpoint</button>
        {history.map((item,i)=><details key={i}><summary>{item.title}</summary>
          <p>Changed fields: {Object.keys(project).filter(k=>item.data[k]!==project[k]).join(', ')||'None'}</p>
          <button disabled={pending} onClick={()=>replace(item.data)}>Restore</button></details>)}
      </aside>
      <div className="labStage">
        <nav>{['Page','Square','Story','Motion','Film','Source'].map(t=><button key={t} aria-pressed={tab===t} onClick={()=>show(t)}>{t}</button>)}</nav>
        <p role="status">{checks.join(' · ')||'Ready for kit export'} · Text {ink} · Contrast {ratio.toFixed(2)}:1</p>
        {notice&&<p role="alert">{notice}</p>}
        {tab==='Page'&&<iframe title="Interactive price calculator" sandbox="allow-scripts" srcDoc={page(project)}/>}
        {(tab==='Square'||tab==='Story')&&<img alt={project.headline||'Artwork preview'} src={'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(artwork(project,tab==='Story'))}/>}
        <div hidden={tab!=='Motion'}><LaunchFilm project={project} active={tab==='Motion'}/></div>
        <div hidden={tab!=='Film'}><LabsFilm color={project.color}/></div>
        {tab==='Source'&&<><p>The kit includes HTML, SVGs, brand tokens, notes, project JSON a Figma development plugin and optional scripts for Photoshop, Blender and After Effects. See README.txt before running scripts. Import figma/manifest.json in Figma Desktop to insert both designs.</p><pre>{page(project)}</pre></>}
      </div>
    </div>
  </main>;
}
