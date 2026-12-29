import type {StudioProject,StudioCanvasNode} from '../types/studio';
export type DiskFile={name:string,body:string,changed?:boolean};
const extensions={document:'md',note:'txt',code:'txt',html:'html',sheet:'json',svg:'svg'};
export function assetName(n:StudioCanvasNode,i:number){
  return 'asset-'+i+'.'+(extensions[n.kind]||'json');
}
export function body(n:StudioCanvasNode):string{
  if(n.kind==='sheet')return JSON.stringify(n.sheetData??[],null,2);
  if(n.kind==='note')return n.noteText??n.content??'';
  if(Object.hasOwn(extensions,n.kind))return n.content??'';
  return JSON.stringify(n,null,2);
}
export function boardFiles(p:StudioProject){
  const entries=p.nodes.map((n,i)=>({
    name:assetName(n,i),id:n.id,body:body(n),
    dependencies:p.edges.filter(e=>e.toNodeId===n.id).map(e=>e.fromNodeId)
  }));
  return [{name:'project.json',body:JSON.stringify(p,null,2),id:p.id,dependencies:[]},...entries];
}
export function textPatch(n:StudioCanvasNode,value:string){
  if(n.kind==='svg')return {...n,content:value,mediaUrl:'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(value),thumbnailUrl:undefined};
  if(n.kind==='note')return {...n,noteText:value,content:value};
  if(n.kind==='sheet'){
    const sheetData=JSON.parse(value);
    if(!Array.isArray(sheetData)||!sheetData.every(row=>Array.isArray(row)&&row.every(c=>typeof c==='string')))throw Error('Expected a JSON table of strings');
    return {...n,sheetData};
  }
  if(!Object.hasOwn(extensions,n.kind))throw Error('This asset requires its native editor');
  return {...n,content:value};
}
export function applyEdits(p:StudioProject,files:DiskFile[]){
  const base=JSON.parse(files.find(f=>f.name==='project.json')!.body) as StudioProject;
  if(base.id!==p.id||files.some(f=>f.name==='project.json'&&f.changed))throw Error('Wrong project or modified manifest. Reopen a clean revision.');
  const edits=new Map<string,string>();
  for(const [i,n] of base.nodes.entries()){
    const disk=files.find(f=>f.name===assetName(n,i));
    if(!disk)throw Error('Missing asset for '+n.title);
    if(body(n)===disk.body)continue;
    const current=p.nodes.find(item=>item.id===n.id);
    if(!current||current.kind!==n.kind||body(current)!==body(n)&&body(current)!==disk.body)
      throw Error('Conflict on '+n.title+'. Save a separate revision before merging.');
    edits.set(n.id,disk.body);
  }
  return p.nodes.map(n=>edits.has(n.id)?textPatch(n,edits.get(n.id)!):n);
}
export function runWires(p:StudioProject){
  const byId=new Map(p.nodes.map(n=>[n.id,n]));
  const busy=new Set<string>(),done=new Set<string>();
  if(!p.edges.length)throw Error('Draw a wire into a document, note or HTML node first.');
  if(byId.size!==p.nodes.length)throw Error('Duplicate node identifiers');
  for(const edge of p.edges)if(!byId.has(edge.fromNodeId)||!byId.has(edge.toNodeId))throw Error('Disconnected wire');
  function visit(id:string):StudioCanvasNode{
    if(busy.has(id))throw Error('Cycle detected. Remove a return wire.');
    const n=byId.get(id)!;
    if(done.has(id))return n;
    busy.add(id);
    const parents=p.edges.filter(e=>e.toNodeId===id).map(e=>visit(e.fromNodeId));
    if(parents.length){
      if(!['document','note','html'].includes(n.kind))throw Error('Unsupported target: '+n.title);
      if(parents.some(a=>!Object.hasOwn(extensions,a.kind)||!body(a).trim()))throw Error('Use populated text, sheet or code sources.');
      let output=parents.map(body).join('\n\n');
      if(output.length>500000)throw Error('Output exceeds 500,000 characters');
      if(n.kind==='html')output='<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>body{max-width:66ch;margin:8vh auto;padding:1rem;font:20px/1.6 system-ui;white-space:pre-wrap;overflow-wrap:anywhere}</style><body>'+output.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')+'</body>';
      byId.set(id,textPatch(n,output));
    }
    busy.delete(id);done.add(id);
    return byId.get(id)!;
  }
  return p.nodes.map(n=>visit(n.id));
}

// Plan drafts can only propose plain text. The graph compiler owns IDs and edges.
export function compileDraft(p:StudioProject,proposal:unknown):StudioProject{
  const sections=(proposal as {sections?:unknown})?.sections;
  if(!Array.isArray(sections)||!sections.length||sections.length>8||
    sections.some(s=>typeof s!=='string'||!s.trim()||s.length>4000))
    throw Error('Expected one to eight non-empty text sections. Retry with a shorter brief.');
  const now=new Date().toISOString();
  const y=Math.max(0,...p.nodes.map(n=>n.y+n.height))+50;
  const nodes:StudioCanvasNode[]=[...sections,''].map((content,i)=>({
    id:crypto.randomUUID(),kind:i===sections.length?'html':'document',
    title:i===sections.length?'Draft page':'Section '+(i+1),content,
    projectId:p.id,x:i===sections.length?450:40,y:i===sections.length?y:y+i*235,
    width:350,height:210,zIndex:p.nodes.length+i+1,createdAt:now,updatedAt:now
  }));
  const edges=nodes.slice(0,-1).map(n=>({id:crypto.randomUUID(),fromNodeId:n.id,toNodeId:nodes.at(-1)!.id}));
  const built=runWires({...p,nodes,edges});
  if(!built.at(-1)?.content?.startsWith('<!doctype html>'))throw Error('Page build failed.');
  return {...p,nodes:[...p.nodes,...built],edges:[...p.edges,...edges]};
}
