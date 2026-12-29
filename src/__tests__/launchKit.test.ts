import {expect,it} from 'vitest';
import {timeline,writeKit} from '../../electron/resolve-kit.cjs';
import {campaignBoard} from '../lib/campaignBoard';
import {blank} from '../lib/labsProject';
import {boardFiles,textPatch} from '../lib/boardFiles';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {deflateSync,crc32} from 'node:zlib';

function png(width:number,height:number){
 const uint=(n:number)=>{const b=Buffer.alloc(4);b.writeUInt32BE(n);return b};
 function chunk(key:string,b:Buffer){
   const data=Buffer.concat([Buffer.from(key),b]);
   return Buffer.concat([uint(b.length),data,uint(crc32(data))]);
 }
 return 'data:image/png;base64,'+Buffer.concat([
   Buffer.from('89504e470d0a1a0a','hex'),
   chunk('IHDR',Buffer.concat([uint(width),uint(height),Buffer.from([8,2,0,0,0])])),
   chunk('IDAT',deflateSync(Buffer.alloc((width*3+1)*height))),chunk('IEND',Buffer.alloc(0))
 ]).toString('base64');
}
it('turns a launch kit into six independent editable assets',()=>{
 const p=campaignBoard({...blank,name:'Test',headline:'New',copy:'Pitch',action:'Quote'});
 const files=boardFiles(p);
 expect(files).toHaveLength(7);
 expect(files[2].body).toContain('Price calculator');
 expect(textPatch(p.nodes[3],'<svg/>').mediaUrl).toContain('%3Csvg');
 expect(JSON.parse(files[6].body).name).toBe('Test');
});
it('writes three real images and a contiguous, path-safe timeline for both orientations',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'film & shots-'));
 try{
   for(const portrait of [true,false]){
     const cards=Array(3).fill(png(portrait?720:1280,portrait?1280:720));
     const xml=await readFile(await writeKit(dir,{cards,portrait,seconds:3}),'utf8');
     expect(xml.match(/<asset-clip /g)).toHaveLength(3);
     expect(xml).toContain('duration="9s"');
     expect(xml).toContain('offset="6s"');
     expect(xml).toContain('%20&amp;%20');
     await expect(writeKit(dir,{cards,portrait:!portrait,seconds:3})).rejects.toThrow();
   }
   expect(()=>timeline(dir,false,NaN)).toThrow();
 }finally{await rm(dir,{recursive:true,force:true})}
});
