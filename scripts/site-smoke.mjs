// Use an isolated browser context. No accounts, credentials or production writes.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
const url = new URL(process.env.SITE_URL || 'http://127.0.0.1:3849');
if ((url.protocol !== 'https:' && url.hostname !== '127.0.0.1') || url.username || url.password || url.pathname !== '/' || url.search || url.hash) throw Error('Expected HTTPS website origin');
const origin = url.origin;
const browser = await chromium.launch({headless:true});
const failures = [];
async function check(name, fn) {
  try { await fn(); console.log('PASS', name); }
  catch (err) { failures.push(name); console.error('FAIL',name,err.message.slice(0,450)); }
}
try {
  const health = await fetch(origin+'/api/health',{signal:AbortSignal.timeout(60000)});
  assert.ok(health.ok && health.headers.get('content-type')?.includes('json'),'Health endpoint unavailable');
  for (const [width,height] of [[320,568],[390,844],[740,360],[1440,900]]) {
    await check('Guest workspace '+width+'x'+height,async()=>{
      const page = await browser.newPage({viewport:{width,height},hasTouch:width<768});
      page.setDefaultTimeout(20000);
      try {
        await page.goto(origin,{waitUntil:'domcontentloaded'});
        const open = page.getByRole('button',{name:/Open local workspace/i});
        await open.waitFor();
        const decline=page.getByRole('button',{name:'Close and keep analytics off'});
        if(await decline.isVisible()) await decline.click();
        await open.scrollIntoViewIfNeeded();
        const box=await open.boundingBox();
        assert.ok(box && box.x>=-1 && box.x+box.width<=width+1 && box.height>=44,'Guest button clipped');
        await open.click();
        await page.waitForFunction(()=>localStorage.getItem('jottings_vault_owner_uid_v1')==='local-guest-vault');
        if(width<768) {
          const nav=page.getByRole('navigation',{name:'Mobile workspace navigation'});
          await nav.getByRole('button',{name:'More'}).click();
          const sheet=page.getByRole('dialog',{name:'Workspace tools'});
          await sheet.waitFor();
          const rect=await sheet.boundingBox();
          assert.ok(rect && rect.y>=-1 && rect.height<=height+1);
          await sheet.getByRole('button',{name:'Close workspace tools'}).click();
          await nav.getByRole('button',{name:'Create new note'}).click();
        }
        await page.reload({waitUntil:'domcontentloaded'});
        await page.locator('[data-topbar]').first().waitFor();
        await open.waitFor({state:'hidden'});
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      } finally { await page.close(); }
    });
  }
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
  page.setDefaultTimeout(15000);
  for(const slug of ['markdown','latex','graph','map','cards','equation','circuit','python']) {
    await check(slug, async()=>{
      await page.goto(origin+'/tools/'+slug,{waitUntil:'domcontentloaded'});
      await page.getByRole('button',{name:'Download source'}).waitFor();
      const input=page.locator('textarea');
      assert.ok(await input.isVisible());
      if(slug==='equation') {
        await input.fill('1,-6,8');
        await page.getByText('x = 4 or 2',{exact:true}).waitFor();
      }
      if(slug==='circuit') {
        await input.fill('12,100,200');
        await page.getByText(/0.04 A/).waitFor();
      }
      if(slug==='markdown') {
        await input.fill('# Test heading');
        await page.getByRole('heading',{name:'Test heading'}).waitFor();
      }
      if(slug==='cards') {
        await page.getByRole('button',{name:/What is FIFO/}).click();
        await page.getByText('First in, first out',{exact:true}).waitFor();
      }
      if(slug==='latex') await page.locator('.katex').first().waitFor();
      if(slug==='graph') await page.locator('path.recharts-line-curve').first().waitFor();
      if(slug==='map') await page.getByText('Arrays',{exact:true}).waitFor();
      if(slug==='python') await page.getByRole('button',{name:'Send and run'}).waitFor();
    });
  }
  for(const path of ['/login','/signup','/contact','/privacy','/terms']) {
    await check(path,async()=>{
      const response=await page.goto(origin+path,{waitUntil:'domcontentloaded'});
      assert.ok(response.ok());
      await page.waitForFunction(()=>document.body.innerText.trim().length>100);
      assert.doesNotMatch(await page.locator('body').innerText(),/Workspace Initialization Error|Page not found/i);
    });
  }
} finally { await browser.close(); }
if(failures.length) throw Error('Failed checks: '+failures.join(', '));
