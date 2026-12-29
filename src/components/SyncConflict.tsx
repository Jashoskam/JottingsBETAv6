import React, { useEffect, useState } from 'react';
import type { JotDocument } from '../types';
import { supabase, mapRowToJotDocument, canUseCloudStorage } from '../lib/supabase';

export function SyncConflict({ local, owner, resolve, dismiss }: {
  local: JotDocument; owner: string; resolve: (doc: JotDocument) => void; dismiss: () => void;
}) {
  const [remote, setRemote] = useState<JotDocument | null>(null);
  const [error, setError] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    setError(false);
    setRemote(null);
    void (async () => {
      try {
        if (!canUseCloudStorage(owner)) throw new Error();
        const { data, error } = await supabase.from('jottings').select('*').eq('id', local.id).single();
        if (error || !data) throw new Error();
        if (active) setRemote(mapRowToJotDocument(data));
      } catch { if (active) setError(true); }
    })();
    return () => { active = false; };
  }, [owner, local.id, attempt]);
  return <div className="fixed inset-0 z-[9999] grid place-items-center bg-black/60 p-4">
    <section role="dialog" aria-modal="true" aria-label="Resolve note conflict" className="w-full max-w-3xl rounded-2xl bg-white p-6 text-neutral-900 shadow-xl dark:bg-neutral-900 dark:text-white">
      <h2 className="text-lg font-semibold">Which version should sync?</h2>
      <p className="my-3 text-sm">This note changed on another device. Download a copy before replacing either version.</p>
      <div className="grid gap-3 sm:grid-cols-2">{[local, remote].map((doc,i) =>
        <div key={i} className="min-w-0 rounded-xl border border-neutral-400/40 p-4">
          <strong>{i ? 'Cloud' : 'This device'}</strong>
          {doc ? <>
            <p className="my-2 truncate">{doc.title}</p>
            <p className="text-xs">{new Date(doc.updatedAt).toLocaleString()} · {doc.blocks.length} blocks</p>
            <pre className="my-3 h-32 overflow-auto whitespace-pre-wrap break-words text-xs">{doc.blocks.map(b=>b.content || '['+b.type+']').join('\n')}</pre>
            <button className="text-sm underline" onClick={()=>{
              const link=document.createElement('a');
              link.href=URL.createObjectURL(new Blob([JSON.stringify(doc)],{type:'application/json'}));
              link.download=i?'cloud-note.json':'device-note.json'; link.click();
              setTimeout(()=>URL.revokeObjectURL(link.href),1000);
            }}>Download JSON</button>
            <button disabled={!remote} className="mt-3 block w-full rounded-lg bg-blue-600 p-2 text-sm text-white disabled:opacity-40" onClick={()=>remote && resolve({...doc,revision:remote.revision})}>{i?'Use cloud version':'Keep device version'}</button>
          </> : error ? <button className="block underline" onClick={()=>retry(v=>v+1)}>Cloud copy unavailable. Retry</button> : <p>Loading…</p>}
        </div>)}</div>
      <button autoFocus className="mt-4 text-sm underline" onClick={dismiss}>Decide later</button>
    </section>
  </div>;
}
