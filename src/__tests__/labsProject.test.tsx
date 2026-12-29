import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {runInNewContext} from 'node:vm';
import {blank,handoff,page,palette,readProject,suggest} from '../lib/labsProject';
import {cutList,relinkCuts,timelineLength,type Shot} from '../lib/labsTimeline';
import {inputsForStep,referenceText,validateGenerated} from '../server/artifactFlow';
import type {StudioArtifact} from '../types/studio';
import LocalLabs from '../components/LocalLabs';

const p={...blank,name:'Signal',brief:'For designers',headline:'A & B',copy:'Pitch',action:'Estimate',price:450,notes:'PRIVATE'};
afterEach(()=>vi.unstubAllGlobals());
describe('Local JottingLabs',()=>{
  it('opens with no server, model or browser storage',()=>{
    const html=renderToStaticMarkup(<LocalLabs/>);
    expect(html).toContain('sandbox="allow-scripts"');
    expect(html).toContain('Creative brief');
  });
  it('round trips project data and strips unexpected fields',()=>{
    const kit=handoff(p);
    expect(readProject({...JSON.parse(kit['project.json']),url:'ignore'})).toEqual(p);
    expect(kit['square.svg']).toContain('A &amp; B');
    expect(kit['story.svg']).toContain('height="1920"');
    expect(kit['index.html']).not.toContain(p.notes);
    expect(JSON.parse(kit['figma/manifest.json']).main).toBe('code.js');
    expect(()=>handoff(blank)).toThrow();
  });
  it('validates inputs and escapes imported markup',()=>{
    for(const invalid of [{color:'red'},{price:-1},{price:Infinity},{action:5},{brief:'x'.repeat(1801)}]){
      expect(()=>readProject({...p,...invalid})).toThrow();
    }
    const kit=handoff({...p,headline:'<b>Title</b>'});
    expect(kit['index.html']).not.toContain('<b>Title');
    expect(kit['square.svg']).not.toContain('<b>Title');
  });
  it('runs the exported calculator and rejects invalid counts',()=>{
    const input={validity:{valid:true},valueAsNumber:3,oninput:()=>{}};
    const output={textContent:''};
    const script=page(p).match(/<script>(.*?)<\/script>/)![1];
    runInNewContext(script,{document:{querySelector:(s:string)=>s==='input'?input:output}});
    input.oninput();
    expect(output.textContent).toBe('₹1,350');
    input.validity.valid=false;input.oninput();
    expect(output.textContent).toContain('whole units');
  });
  it('chooses high contrast ink',()=>{
    for(let i=0;i<256;i++) expect(palette('#'+i.toString(16).padStart(2,'0').repeat(3)).ratio).toBeGreaterThanOrEqual(4.5);
  });
  it('sends only requested fields to loopback and refuses incomplete copy',async()=>{
    const fetcher=vi.fn(async()=>Response.json({response:'{}'}));
    vi.stubGlobal('fetch',fetcher);
    await expect(suggest(p,'local',new AbortController().signal)).rejects.toThrow();
    expect(JSON.stringify(fetcher.mock.calls)).not.toContain(p.notes);
    expect(JSON.stringify(fetcher.mock.calls)).toContain('127.0.0.1:11434');
  });
  it('checks sequence limits and trims',()=>{
    const shot={duration:10,start:3,end:6} as Shot;
    expect(timelineLength([shot,shot])).toBe(6);
    for(const shots of [[],Array(13).fill(shot),[{...shot,end:3.1}],[{...shot,end:11}],[{...shot,duration:201,end:201}]]){
      expect(()=>timelineLength(shots)).toThrow();
    }
  });
  it('uses only current direct parent outputs from this project',()=>{
    const file={projectId:'a',content:'approved text',title:'brief',kind:'document'} as StudioArtifact;
    const outputs=new Map([['parent',[file,{...file,projectId:'b'}]],['other',[file]]]);
    const parents=inputsForStep(['parent'],outputs,'a');
    expect(parents).toEqual([file]);
    expect(referenceText(parents)).toContain('approved text');
    expect(referenceText([{...file,kind:'image'}])).toBe('');
    expect(inputsForStep(['parent'],new Map(),'a')).toEqual([]);
    expect(()=>validateGenerated('','document')).toThrow();
    expect(()=>validateGenerated('loading','html')).toThrow();
    expect(()=>validateGenerated('<svg>','svg')).toThrow();
  });
});

it('keeps special characters in native handoffs inside string literals',()=>{
  const files=handoff({...p,name:'"A"\\B 🌱',headline:'Line\nTwo'});
  for(const key of ['native/after-effects.jsx','native/photoshop.jsx','figma/code.js']){
    const script=files[key].replace(/^#target photoshop\n/,'');
    expect(()=>new Function(script)).not.toThrow();
  }
  expect(files['native/blender.py']).toContain('json.loads(');
});

it('relinks cut lists by source and preserves order and captions',()=>{
  const a={file:{name:'a.mov',size:42},start:1,end:3,duration:5,caption:'Intro'} as Shot;
  const b={...a,file:{name:'b.mov',size:61},caption:'Final'} as Shot;
  const saved=cutList([a,b]);
  expect(relinkCuts(saved,[b,a])).toEqual([a,b]);
  expect(()=>relinkCuts(saved,[b])).toThrow('original clip');
  expect(()=>relinkCuts(saved,[{...a,duration:1},b])).toThrow();
});
