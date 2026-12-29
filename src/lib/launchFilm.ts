import {palette,type Project} from './labsProject';

export function paint(canvas:HTMLCanvasElement,p:Project,portrait:boolean,scene:number,t:number){
 const w=portrait?720:1280,h=portrait?1280:720;
 if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
 const c=canvas.getContext('2d');
 if(!c)throw Error('Canvas unavailable');
 const ink=palette(p.color).ink;
 const fg=scene===1?p.color:ink,bg=scene===1?ink:p.color;
 c.fillStyle=bg;c.fillRect(0,0,w,h);
 c.save();
 c.translate(w*(portrait?.58:.78),h*(portrait?.30:.45));
 c.scale(1+.12*t,1+.12*t);
 c.strokeStyle=fg;c.lineWidth=2.2;
 for(let i=0;i<18;i++){
   c.beginPath();
   c.ellipse(0,0,295,88+i*3,i*.125+t*.58+scene,0,Math.PI*2);
   c.stroke();
 }
 c.restore();
 const x=52;
 c.fillStyle=fg;c.font='600 22px system-ui';
 c.fillText(p.name,x,60,w-205);c.fillText('0'+(scene+1)+' / 03',w-138,60);
 const max=portrait?w-104:w*.55;
 const value=[p.name,p.headline,p.action][scene].trim();
 let size=portrait?104:118,lines:string[]=[];
 for(;size>20;size-=2){
   c.font='bold '+size+'px system-ui';
   lines=[];
   for(const word of value.split(/\s+/)){
     if(!lines.length||c.measureText(lines.at(-1)+' '+word).width>max)lines.push(word);
     else lines[lines.length-1]+=' '+word;
   }
   if(lines.length*size< (portrait?450:370)&&lines.every(s=>c.measureText(s).width<=max))break;
 }
 const lift=45*Math.pow(Math.max(0,1-t*4),3);
 const bottom=h-120;
 c.fillStyle=bg;
 c.fillRect(24,bottom-lines.length*size-14,max+35,lines.length*size+76);
 c.fillStyle=fg;
 lines.forEach((line,i)=>c.fillText(line,x,bottom-(lines.length-i-1)*size+lift,max));
 c.fillRect(x,h-60,(w-2*x)*(scene+t)/3,4);
}
export async function encode(p:Project,portrait:boolean,seconds:number,signal:AbortSignal,progress:(ratio:number)=>void){
 const canvas=document.createElement('canvas');
 paint(canvas,p,portrait,0,0);
 const mime=['video/mp4;codecs=avc1.42E01F','video/webm;codecs=vp8','video/webm'].find(s=>MediaRecorder.isTypeSupported(s));
 if(!mime)throw Error('No compatible encoder');
 const stream=canvas.captureStream(30);
 const chunks:Blob[]=[];
 let frame=0,timeout=0,rec:MediaRecorder|undefined;
 const listeners=new AbortController();
 try{
   signal.throwIfAborted();
   const encoder=rec=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:5000000});
   return await new Promise<Blob>((resolve,reject)=>{
     const fail=()=>reject(Error('Recording interrupted. Keep this tab visible and try again.'));
     signal.addEventListener('abort',fail,{signal:listeners.signal});
     document.addEventListener('visibilitychange',()=>{if(document.hidden)fail()},{signal:listeners.signal});
     encoder.onerror=fail;
     encoder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
     let complete=false;
     encoder.onstop=()=>complete&&chunks.length?resolve(new Blob(chunks,{type:encoder.mimeType||mime})):fail();
     encoder.start();
     const start=performance.now();
     timeout=window.setTimeout(fail,seconds*3000+6000);
     function draw(){
       try{
         const pos=Math.min(3,(performance.now()-start)/(seconds*1000));
         const index=Math.min(2,Math.floor(pos));
         paint(canvas,p,portrait,index,pos-index);
         progress(pos/3);
         if(pos>=3){complete=true;encoder.stop()}else frame=requestAnimationFrame(draw);
       }catch(e){reject(e)}
     }
     draw();
   });
 }finally{
   listeners.abort();clearTimeout(timeout);cancelAnimationFrame(frame);
   if(rec&&rec.state!=='inactive')rec.stop();
   stream.getTracks().forEach(t=>t.stop());
 }
}
