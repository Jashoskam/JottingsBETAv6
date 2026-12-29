import {nativeFiles} from './labsHandoff';
export const limits = {name: 40, brief: 1800, headline: 80, copy: 420, action: 32, color: 7, notes: 2000};
export type Project = Record<keyof typeof limits,string> & {price:number};
export const blank:Project = {name:'', brief:'', headline:'', copy:'', action:'', color:'#cdf46a', notes:'', price:0};

export function readProject(value:unknown):Project {
  if(!value || typeof value !== 'object') throw Error('Expected a project object.');
  const raw=value as Project;
  const project={...blank};
  for(const k of Object.keys(limits) as (keyof typeof limits)[]) {
    if(typeof raw[k]!=='string'||raw[k].length>limits[k]||/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(raw[k]))
      throw Error('Invalid field: '+k);
    project[k]=raw[k];
  }
  if(!/^#[0-9a-f]{6}$/i.test(project.color)) throw Error('Expected a six-digit hex color.');
  if(!Number.isSafeInteger(raw.price)||raw.price<0||raw.price>100000000) throw Error('Enter a whole price from 0 to 100,000,000.');
  return {...project,price:raw.price};
}

export function problems(p:Project){
  return (['name','headline','copy','action'] as const).filter(k=>!p[k].trim()).map(k=>'Add '+k);
}
export function palette(hex:string) {
  const [r,g,b]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255)
    .map(x=>x<=0.04045?x/12.92:((x+0.055)/1.055)**2.4);
  const lum=.2126*r+.7152*g+.0722*b;
  const black=(lum+.05)/.05, white=1.05/(lum+.05);
  return {ink:black>=white?'#000000':'#ffffff',ratio:Math.max(black,white)};
}
function escapeText(text:string){
  return text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
}
export function artwork(project:Project,portrait=false){
  const p=readProject(project), h=portrait?1920:1080, ink=palette(p.color).ink;
  const line=(s:string,y:number,size:number)=>{
    const fit=Array.from(s).length*size*.6>930?' textLength="930" lengthAdjust="spacingAndGlyphs"':'';
    return '<text x="72" y="'+y+'" font-size="'+size+'"'+fit+'>'+escapeText(s)+'</text>';
  };
  const words=p.headline.trim().split(/\s+/);
  const rows:string[]=[];
  for(const word of words){
    if(!rows.length||Array.from(rows.at(-1)+' '+word).length>20) rows.push(word);
    else rows[rows.length-1]+=' '+word;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="${h}" viewBox="0 0 1080 ${h}">
<title>${escapeText(p.name)}</title><rect width="1080" height="${h}" fill="${p.color}"/>
<g fill="none" stroke="${ink}" stroke-width="5">${Array.from({length:10},(_,i)=>'<ellipse cx="790" cy="'+(h*.28)+'" rx="370" ry="96" transform="rotate('+i*12+' 790 '+h*.28+')"/>').join('')}</g>
<g font-family="Arial,sans-serif" fill="${ink}" font-weight="bold">
${line(p.name,93,34)}${rows.map((row,i)=>line(row,h-145-(rows.length-i-1)*85,76)).join('')}
${line(p.action+'  ↗',h-48,36)}</g></svg>`;
}
export function page(project:Project){
  const p=readProject(project), e=escapeText;
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>${e(p.name)}</title><style>
body{margin:0;background:${p.color};color:${palette(p.color).ink};font:18px/1.5 system-ui;overflow-wrap:anywhere}
main{max-width:56rem;margin:auto;padding:7vw}h1{font-size:clamp(38px,8vw,100px);line-height:1;letter-spacing:-.055em;margin:12vh 0 3vh}
p{max-width:45ch;white-space:pre-line}details{border-top:2px solid;margin-top:8vh;padding-top:1rem}summary{cursor:pointer;font-weight:bold}
input{width:6rem;padding:.6rem;font-size:1rem;border-radius:10px}output{display:block;font-size:2rem}
</style><main><strong>${e(p.name)}</strong><h1>${e(p.headline)}</h1><p>${e(p.copy)}</p>
<details><summary>${e(p.action)} · Price calculator</summary><p>₹${p.price} per unit</p>
<label>Units <input type="number" min="1" max="10000" step="1" required value="1"></label>
<output aria-live="polite">₹${p.price}</output></details></main>
<script>const units=document.querySelector('input');units.oninput=()=>{document.querySelector('output').textContent=units.validity.valid?'₹'+(units.valueAsNumber*${p.price}).toLocaleString('en-IN'):'Enter 1–10,000 whole units'}</script></html>`;
}

export function handoff(project:Project){
  const p=readProject(project);
  if(problems(p).length) throw Error(problems(p).join(', '));
  const square=artwork(p), story=artwork(p,true);
  return {
    ...nativeFiles(p,palette(p.color).ink),
    'index.html':page(p),'square.svg':square,'story.svg':story,
    'project.json':JSON.stringify(p,null,2),
    'tokens.json':JSON.stringify({background:p.color,foreground:palette(p.color).ink},null,2),
    'brief.txt':[p.name,p.brief,p.notes].join('\n\n'),
    'figma/manifest.json':JSON.stringify({name:'JottingLabs • Import artwork',api:'1.0.0',documentAccess:'dynamic-page',main:'code.js',editorType:['figma'],networkAccess:{allowedDomains:['none']}}),
    'figma/code.js':`const nodes = ${JSON.stringify([square,story])}.map((svg,i)=>{
      const frame=figma.createNodeFromSvg(svg);
      frame.name=i?'Story':'Square';
      frame.x=figma.viewport.center.x+i*1160;
      frame.y=figma.viewport.center.y;
      return frame;
    });
    figma.currentPage.selection=nodes;
    figma.viewport.scrollAndZoomIntoView(nodes);
    figma.closePlugin();`
  };
}

// The model can suggest copy only. No tools, account data, private notes or media.
export async function suggest(p:Project,model:string,signal:AbortSignal) {
  if(!model.trim()||!p.brief.trim()) throw Error('Add a brief and an installed Ollama model name.');
  const response=await fetch('http://127.0.0.1:11434/api/generate',{
    method:'POST',credentials:'omit',redirect:'error',signal,headers:{'Content-Type':'application/json'},
    body:JSON.stringify({model:model.trim(),stream:false,format:'json',
      prompt:'Write product copy in the language of this brief. Return JSON with strings headline (max 80 characters), copy (max 420), action (price calculator button, max 32). Product: '+p.name+'\nBrief: '+p.brief})
  });
  if(!response.ok) throw Error('Ollama returned '+response.status+'. Check the model and allowed origin.');
  const {headline,copy,action}=JSON.parse((await response.json()).response);
  const result=readProject({...p,headline,copy,action});
  if([headline,copy,action].some(v=>!v.trim())) throw Error('The model returned incomplete copy.');
  return result;
}
