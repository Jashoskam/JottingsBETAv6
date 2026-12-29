const fs = require('node:fs/promises');
const path = require('node:path');
const {constants} = require('node:fs');
const crypto = require('node:crypto');
const digest = data => crypto.createHash('sha256').update(data).digest('hex');
const valid = name => /^(project\.json|index\.html|asset-[0-9]{1,4}\.(md|txt|json|svg|html)|square\.svg|story\.svg)$/.test(name);
const limit = 32 * 1024 * 1024;

async function readFile(root,name){
  if(!valid(name) && name!=='registry.json') throw Error('Invalid asset path');
  const file=await fs.open(path.join(root,name),constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  try{
    const stat=await file.stat();
    if(!stat.isFile()||stat.nlink!==1||stat.size>limit)throw Error('Unsupported file or too large');
    return await file.readFile('utf8');
  }finally{await file.close()}
}

async function snapshot(parent,files){
  if(!Array.isArray(files)||files.length>501||!files.some(f=>f.name==='project.json'))throw Error('Invalid project');
  let bytes=0;
  const names=new Set();
  const assets=files.map(({name,body,id,dependencies})=>{
    if(typeof name!=='string'||!valid(name)||names.has(name)||typeof body!=='string')throw Error('Invalid asset');
    names.add(name);
    const size=Buffer.byteLength(body);
    bytes+=size;
    if(bytes>limit)throw Error('Project exceeds 32 MiB. Export large media separately.');
    return {name,id,dependencies,size,sha256:digest(body)};
  });
  const root=await fs.mkdtemp(path.join(await fs.realpath(parent),'JottingLabs-'+Date.now()+'-'));
  try{
    for(const f of files){
      await fs.writeFile(path.join(root,f.name),f.body,{flag:'wx',mode:0o600});
      if(await readFile(root,f.name)!==f.body)throw Error('File verification failed');
    }
    const registry=JSON.stringify({version:1,created:new Date().toISOString(),assets},null,2);
    await fs.writeFile(path.join(root,'registry.json'),registry,{flag:'wx',mode:0o600});
    return {root,assets};
  }catch(err){throw Error('Incomplete save in '+root+': '+err.message)}
}

async function inspect(root){
  const data=JSON.parse(await readFile(root,'registry.json'));
  if(data.version!==1||!Array.isArray(data.assets)||data.assets.length>501)throw Error('Invalid registry');
  const files=[];
  let bytes=0;
  for(const entry of data.assets){
    if(typeof entry.name!=='string'||!valid(entry.name))throw Error('Invalid registry path');
    const body=await readFile(root,entry.name);
    bytes+=Buffer.byteLength(body);
    if(bytes>limit)throw Error('Project too large');
    files.push({name:entry.name,body,changed:digest(body)!==entry.sha256});
  }
  return files;
}
module.exports={snapshot,inspect};
