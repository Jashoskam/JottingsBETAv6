// Run with playwright-core installed and either a local web server or a packaged Electron binary.
import { chromium, _electron as electron } from 'playwright-core';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const profile=await mkdtemp(join(tmpdir(),'jottings-recovery-'));
const binary=process.env.JOTTINGS_TEST_DESKTOP;
const origin='http://127.0.0.1:3849';
const marker='Recovery-'+crypto.randomUUID();
let instance;
try {
  if (!binary) {
    instance=await chromium.launch({headless:true});
    try {
      const page=await instance.newPage();
      await page.goto(origin,{waitUntil:'domcontentloaded'});
      const start = page.getByRole('button',{name:/Open local workspace/i});
      await start.waitFor({timeout:30000});
      const decline = page.getByRole('button',{name:'Close and keep analytics off'});
      if (await decline.isVisible()) await decline.click();
      await start.click({timeout:30000});
      await page.waitForFunction(()=>localStorage.getItem('jottings_local_mode_active_v1')==='1' &&
        localStorage.getItem('jottings_vault_owner_uid_v1')==='local-guest-vault');
      await page.reload({waitUntil:'domcontentloaded'});
      await page.waitForFunction(()=>document.body.innerText.includes('Welcome to Your Notes') ||
        Array.from(document.querySelectorAll('input,textarea')).some(el=>el.value==='Welcome to Your Notes'));
    } finally {await instance.close(); instance=null;}
  }
  for (const seed of [true,false]) {
    let page;
    if(binary) {
      instance=await electron.launch({executablePath:binary,args:['--user-data-dir='+profile]});
      page=await instance.firstWindow();
      await page.waitForURL('jottings://app/**');
    } else {
      instance=await chromium.launchPersistentContext(profile,{headless:true});
      page=await instance.newPage();
      if(!seed) await instance.setOffline(true);
      await page.goto(origin,{waitUntil:'domcontentloaded'});
    }
    if(seed) {
      if(!binary) await page.evaluate(()=>Promise.race([navigator.serviceWorker.ready.then(()=>true),new Promise((_,reject)=>setTimeout(()=>reject(Error('Offline shell unavailable')),30000))]));
      await page.evaluate(async title=>{
        const owner='local-guest-vault';
        localStorage.setItem('jottings_local_mode_active_v1','1');
        localStorage.setItem('jottings_vault_owner_uid_v1',owner);
        const db=await new Promise((resolve,reject)=>{
          const r=indexedDB.open('jotting_temp_memory_v1',2);
          r.onupgradeneeded=()=>{
            for(const [name,keyPath] of [['vault_snapshot','ownerUid'],['owner_doc_drafts',['ownerUid','docId']]]) if(!r.result.objectStoreNames.contains(name)) r.result.createObjectStore(name,{keyPath});
          };
          r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
        });
        const now=new Date().toISOString();
        await new Promise((resolve,reject)=>{
          const tx=db.transaction('vault_snapshot','readwrite');
          tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error);
          tx.objectStore('vault_snapshot').put({ownerUid:owner,updatedAtMs:Date.now(),docs:[{id:'doc-recovery',workspaceId:'ws-default-my-workspace',title,createdAt:now,updatedAt:now,tags:[],author:'Test',blocks:[{id:'b-recovery',type:'paragraph',content:title}]}]});
        });
        db.close();
      },marker);
    } else {
      await page.waitForFunction(title=>document.body.innerText.includes(title) || Array.from(document.querySelectorAll('input,textarea')).some(el=>el.value===title),marker,{timeout:30000});
      assert.equal(await page.evaluate(()=>localStorage.getItem('jottings_vault_owner_uid_v1')),'local-guest-vault');
    }
    await instance.close();instance=null;
  }
  console.log('PASS recovery after restart',binary?'packaged desktop':'offline browser');
} finally {await instance?.close();await rm(profile,{recursive:true,force:true});}
