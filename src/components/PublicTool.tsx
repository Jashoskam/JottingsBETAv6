import React, {useEffect, useRef, useState} from 'react';
import Markdown from 'react-markdown';
import gfm from 'remark-gfm';
import math from 'remark-math';
import tex from 'rehype-katex';
import katex from 'katex';
import {LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer} from 'recharts';
import {tools, calculate, type Tool} from '../lib/publicTools';
import {trackAnalyticsEvent} from '../lib/analytics';

function Cards({lines}:{lines:string[]}) {
  const [index,setIndex] = useState(0);
  const [back,setBack] = useState(false);
  const cards = lines.filter(line => line.includes('|'));
  if (!cards.length) return <p>Enter a question and answer separated by |</p>;
  const [front,...answer] = cards[index % cards.length].split('|');
  return <div className="text-center">
    <button className="w-full min-h-44 bg-blue-50 text-blue-950 rounded-xl text-xl" onClick={()=>setBack(!back)}>
      {back ? answer.join('|') : front}
    </button>
    <button className="p-4" onClick={()=>{setBack(false);setIndex((index+1)%cards.length)}}>
      Next · {index%cards.length+1} / {cards.length} →
    </button>
  </div>;
}

function Preview({tool,source}:{tool:Tool,source:string}) {
  const lines = source.split('\n').map(s=>s.trim()).filter(Boolean);
  if (tool==='markdown') return <div className="prose dark:prose-invert [&_h1]:text-3xl [&_p]:my-3 [&_li]:list-disc [&_li]:ml-5">
    <Markdown remarkPlugins={[gfm,math]} rehypePlugins={[tex]} skipHtml components={{
      img:({alt})=><span>{alt || 'Image'} (remote images disabled)</span>
    }}>{source}</Markdown>
  </div>;
  if (tool==='latex') {
    try {
      const html = katex.renderToString(source,{displayMode:true,trust:false,maxExpand:500,maxSize:20});
      return <div dangerouslySetInnerHTML={{__html:html}}/>;
    } catch { return <p>Check your LaTeX syntax.</p>; }
  }
  if (tool==='cards') return <Cards lines={lines}/>;
  if (tool==='map') return <div className="flex items-center">
    <strong className="rounded-xl bg-blue-600 text-white p-3 max-w-[42%]">{lines[0]}</strong>
    <div className="w-5 border-t"/><div className="border-l flex-1">
      {lines.slice(1).map((line,i)=><div className="flex items-center py-2" key={i}>
        <span className="w-4 border-t"/><span className="p-2 border rounded-md">{line}</span>
      </div>)}
    </div>
  </div>;
  const result = calculate(tool,source);
  if (typeof result === 'string') return <p className="text-xl">{result}</p>;
  return <ResponsiveContainer width="100%" height={290}>
    <LineChart data={result}><XAxis dataKey="x" type="number" domain={[-5,5]}/><YAxis/><Tooltip/>
      <Line dataKey="y" stroke="#2563eb" strokeWidth={3} dot={false} isAnimationActive={false}/>
    </LineChart>
  </ResponsiveContainer>;
}

export default function PublicTool({tool}:{tool:Tool}) {
  const [title,help,sample] = tools[tool];
  const [source,setSource] = useState<string>(sample);
  const [output,setOutput] = useState('');
  const [busy,setBusy] = useState(false);
  const [partner,setPartner] = useState<{name:string,href:string}|null>(null);
  const seen = useRef(false);
  useEffect(()=>{
    document.title = title+' | Jottings';
    if (!seen.current) { seen.current=true; trackAnalyticsEvent('tool_open'); }
    const controller = new AbortController();
    fetch('/api/tools/sponsor',{signal:controller.signal}).then(r=>r.json()).then(p=>{
      if (p?.href?.startsWith('https://') && !controller.signal.aborted) {
        setPartner(p);
        trackAnalyticsEvent('sponsor_view');
      }
    }).catch(()=>{});
    return ()=>controller.abort();
  },[title]);
  function download() {
    const link = document.createElement('a');
    link.download = tool+({markdown:'.md',latex:'.tex',python:'.py'}[tool as string] || '.txt');
    link.href = URL.createObjectURL(new Blob([source],{type:'text/plain;charset=utf-8'}));
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),1000);
    trackAnalyticsEvent('tool_export');
  }
  async function run() {
    setBusy(true);
    try {
      const response = await fetch('/api/showcase/execute',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({language:'python',code:source}),signal:AbortSignal.timeout(20000)});
      const data = await response.json();
      setOutput([data.stdout,data.stderr,data.error].filter(Boolean).join('\n') ||
        (response.ok ? 'Finished without output.' : 'Runner unavailable.'));
    } catch { setOutput('Runner unavailable or timed out.'); }
    finally { setBusy(false); }
  }
  return <main className="jot-public-tool h-dvh overflow-auto bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
    <div className="mx-auto max-w-6xl p-5 md:p-10">
      <header className="flex justify-between items-center"><a href="/" className="font-bold text-xl">Jottings</a><a href="/contact">Give feedback ↗</a></header>
      <nav aria-label="Free tools" className="flex overflow-x-auto sm:flex-wrap gap-2 my-5 sm:my-8">{Object.entries(tools).map(([id,[name]])=>
        <a key={id} href={'/tools/'+id} onClick={e=>{if(source!==sample && !confirm('Leave this draft? Download it first to keep a copy.')) e.preventDefault()}}
          aria-current={id===tool?'page':undefined} className={'flex items-center shrink-0 min-h-11 rounded-full px-3 py-2 text-sm '+(id===tool?'bg-blue-600 text-white':'border')}>{name}</a>)}</nav>
      <h1 className="text-3xl font-semibold">{title}</h1>
      <p className="my-3">{help}</p>
      <div className="grid md:grid-cols-2 gap-4">
        <textarea aria-label={title} className="bg-transparent w-full min-w-0 rounded-2xl p-4 border min-h-48 md:min-h-80 font-mono" value={source}
          maxLength={16384} spellCheck={false} onChange={e=>{setSource(e.target.value);setOutput('')}} disabled={busy}/>
        <section className="min-w-0 rounded-2xl border p-5 overflow-auto break-words bg-white dark:bg-slate-900">
          {tool==='python'? <><button className="rounded-lg bg-blue-600 text-white px-4 py-2" disabled={busy} onClick={run}>
            {busy?'Running…':'Send and run'}</button><pre className="my-4 whitespace-pre-wrap">{output}</pre></> :
            <Preview tool={tool} source={source}/>}
        </section>
      </div>
      <div className="my-5 flex flex-wrap gap-4 items-center"><button onClick={download} className="rounded-full bg-blue-600 text-white px-5 py-3">Download source</button>
        <small>Temporary draft · Download before leaving.</small></div>
      {partner && <aside className="text-sm">Sponsored by <a className="underline" rel="sponsored noopener noreferrer" target="_blank"
        href={partner.href} onClick={()=>trackAnalyticsEvent('sponsor_click')}>{partner.name} ↗</a></aside>}
    </div>
  </main>;
}
