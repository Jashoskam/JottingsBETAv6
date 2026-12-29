import {it,expect} from 'vitest';
import {mkdtemp,readFile,writeFile,symlink,unlink,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {snapshot,inspect} from '../../electron/labs-files.cjs';
import {applyEdits,boardFiles,runWires,compileDraft} from '../lib/boardFiles';
import {createFallbackStarterProject} from '../lib/studioShowcaseData';
import type {StudioProject} from '../types/studio';
const p={...createFallbackStarterProject(),nodes:['note','document','html'].map((kind,i)=>({
  kind,id:String(i),title:kind,noteText:i?'':'<Product>',content:''
})),edges:[{fromNodeId:'1',toNodeId:'2'},{fromNodeId:'0',toNodeId:'1'}]} as StudioProject;
it('starts with no demo or connected apps',()=>{
 const project=createFallbackStarterProject();
 expect([project.nodes,project.edges,project.artifacts,project.connectedApps]).toEqual([[],[],[],[]]);
});
it('executes dependencies in order, escapes markup and rejects cycles without modifying originals',()=>{
 expect(runWires(p)[2].content).toContain('&lt;Product&gt;');
 expect(()=>runWires({...p,edges:[...p.edges,{id:'back',fromNodeId:'2',toNodeId:'0'}]})).toThrow('Cycle');
 expect(p.nodes[1].content).toBe('');
});
it('writes real files, validates edits, rejects conflicts and blocks links outside the project',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'board-test-'));
 try{
   const {root,assets}=await snapshot(dir,boardFiles(p));
   expect(assets[3].dependencies).toEqual(['1']);
   const file=join(root,'asset-0.txt');
   expect(await readFile(file,'utf8')).toBe('<Product>');
   await writeFile(file,'Revised externally');
   const loaded=await inspect(root);
   expect(applyEdits(p,loaded)[0].noteText).toBe('Revised externally');
   const conflict=structuredClone(p);conflict.nodes[0].noteText='Other change';
   expect(()=>applyEdits(conflict,loaded)).toThrow('Conflict');
   const second=await snapshot(dir,boardFiles(p));
   expect(second.root).not.toEqual(root);
   await unlink(file);await symlink(join(second.root,'project.json'),file);
   await expect(inspect(root)).rejects.toThrow();
   await expect(snapshot(dir,[...boardFiles(p),{name:'../file',body:''}])).rejects.toThrow();
 }finally{await rm(dir,{recursive:true,force:true})}
});
it('builds reviewed sections without running model code or changing existing nodes',()=>{
 const draft=compileDraft(p,{sections:['Intro','<b>Offer</b>']});
 expect(draft.nodes.at(-1)?.content).toContain('&lt;b&gt;Offer');
 expect(draft.nodes.slice(0,3)).toEqual(p.nodes);
 expect(()=>compileDraft(p,{sections:[{}]})).toThrow();
});
