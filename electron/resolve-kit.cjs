const path=require('node:path');
const fs=require('node:fs/promises');
const {pathToFileURL}=require('node:url');
const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');

function timeline(root,portrait,seconds){
  const width=portrait?720:1280,height=portrait?1280:720;
  if(![2,3,4,5].includes(seconds))throw Error('Unsupported card duration');
  const names=['Opening','Headline','Action'];
  const resources=names.map((name,i)=>{
    const url=escape(pathToFileURL(path.join(root,name+'.png')).href);
    return '<asset id="r'+(i+2)+'" name="'+name+'" start="0s" duration="0s" hasVideo="1" format="r1"><media-rep kind="original-media" src="'+url+'"/></asset>';
  });
  const clips=names.map((name,i)=>'<asset-clip name="'+name+'" ref="r'+(i+2)+'" offset="'+(i*seconds)+'s" start="0s" duration="'+seconds+'s"/>');
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE fcpxml>
<fcpxml version="1.9"><resources>
<format id="r1" frameDuration="1/30s" width="${width}" height="${height}" colorSpace="1-1-1 (Rec. 709)"/>
${resources.join('\n')}</resources>
<library><event name="JottingLabs"><project name="Launch film">
<sequence format="r1" duration="${seconds*3}s" tcStart="0s" tcFormat="NDF"><spine>
${clips.join('\n')}</spine></sequence></project></event></library></fcpxml>`;
}
async function writeKit(parent,{cards,portrait,seconds}){
  if(typeof portrait!=='boolean'||!Array.isArray(cards)||cards.length!==3)throw Error('Three cards required');
  const images=cards.map(card=>{
    if(typeof card!=='string'||card.length>8000000||!card.startsWith('data:image/png;base64,'))throw Error('Invalid image');
    const bytes=Buffer.from(card.slice(22),'base64');
    if(bytes.length<33||bytes.toString('hex',0,8)!=='89504e470d0a1a0a'||bytes.readUInt32BE(16)!==(portrait?720:1280)||bytes.readUInt32BE(20)!==(portrait?1280:720))throw Error('Unexpected PNG dimensions');
    return bytes;
  });
  const root=await fs.mkdtemp(path.join(parent,'JottingLabs-Film-'));
  const xml=timeline(root,portrait,seconds);
  const files=['Opening.png','Headline.png','Action.png','Launch.fcpxml'];
  const payload=[...images,Buffer.from(xml)];
  for(const [i,name] of files.entries()){
    const dest=path.join(root,name);
    await fs.writeFile(dest,payload[i],{flag:'wx',mode:0o600});
    if(!(await fs.readFile(dest)).equals(payload[i]))throw Error('Write verification failed: '+name);
  }
  return path.join(root,files[3]);
}
module.exports={timeline,writeKit};
