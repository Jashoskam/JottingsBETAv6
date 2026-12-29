import {handoff,type Project} from './labsProject';
import {createFallbackStarterProject} from './studioShowcaseData';
import type {StudioCanvasNode,StudioProject} from '../types/studio';

export function campaignBoard(project:Project):StudioProject{
 const kit=handoff(project);
 const id=crypto.randomUUID();
 const stamp=new Date().toISOString();
 const entries:[StudioCanvasNode['kind'],keyof typeof kit][]=[
   ['document','brief.txt'],['html','index.html'],['code','tokens.json'],
   ['svg','square.svg'],['svg','story.svg'],['code','project.json']
 ];
 const nodes=entries.map(([kind,title],i):StudioCanvasNode=>{
   const content=kit[title];
   return {id:crypto.randomUUID(),projectId:id,kind,title,content,
     ...(kind==='svg'?{mediaUrl:'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(content)}:{}),
     x:30+(i%3)*370,y:30+Math.floor(i/3)*315,width:350,height:290,zIndex:i+1,
     createdAt:stamp,updatedAt:stamp,sourceApplication:'JottingLabs'};
 });
 return {...createFallbackStarterProject(),id,title:project.name,nodes};
}
