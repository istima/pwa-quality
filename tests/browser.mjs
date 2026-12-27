import {createServer} from 'node:http';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

// Call with the project's existing Chromium instance. Static resources are
// the actual starter, served by an isolated loopback origin with no account.
export default async function check(browser) {
  const asset = name => readFile(new URL('../plugin/skills/pwa-quality/assets/'+name,import.meta.url),'utf8');
  const worker=await asset('offline-worker.js'), page=await asset('offline.html'), controller=await asset('install.mjs');
  let release=1, failure=false, unavailable=false;
  const server=createServer((req,res)=>{
    res.setHeader('Cache-Control','no-store');
    if (unavailable) return res.destroy();
    if (req.url==='/sw.js') {
      res.setHeader('Content-Type','text/javascript');
      return res.end(worker.replace("PREFIX + '1'","PREFIX + '"+ release +"'"));
    }
    if (req.url==='/install.mjs') {
      res.setHeader('Content-Type','text/javascript');return res.end(controller);
    }
    res.setHeader('Content-Type','text/html');
    if(req.url==='/offline.html'){
      res.setHeader('X-Offline-Page','public-v1');
      return res.end(page);
    }
    if(failure) res.writeHead(503);
    res.end('<html lang="en"><title>Read</title><main>Online</main></html>');
  }).listen(0,'127.0.0.1');
  await once(server,'listening');
  const url='http://127.0.0.1:'+server.address().port;
  const ctx=await browser.newContext();
  try {
    let tab=await ctx.newPage();
    await tab.goto(url);
    await tab.evaluate(async()=>{
      await caches.open('unrelated');
      localStorage.setItem('draft','unfinished');
      await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
    });
    await tab.reload();
    assert(await tab.evaluate(()=>!!navigator.serviceWorker.controller));
    const states=await tab.evaluate(async()=>{
      const c=(await import('/install.mjs')).createInstallController();
      const states=[];
      c.subscribe(s=>states.push(s));
      const e=Object.assign(new Event('beforeinstallprompt',{cancelable:true}),{prompt:async()=>({outcome:'accepted'})});
      dispatchEvent(e);
      const accepted=await c.request();
      dispatchEvent(new Event('appinstalled'));
      return {states,accepted};
    });
    assert.deepEqual(states,{states:['help','native','busy','help','hidden'],accepted:'accepted'});
    failure=true;
    assert.equal((await tab.goto(url+'/read/')).status(),503);
    failure=false;
    for(const target of [2,1]){
      release=target;
      await tab.evaluate(async()=>{await (await navigator.serviceWorker.ready).update()});
      await tab.waitForFunction(async()=>!!(await navigator.serviceWorker.ready).waiting);
      assert.equal(await tab.evaluate(()=>localStorage.draft),'unfinished');
      await tab.close();
      tab=await ctx.newPage();
      await tab.goto(url);
      await tab.waitForFunction(async n=>{
        const keys=await caches.keys();
        return keys.length===2 && keys.includes('unrelated') && keys.includes('reading-example:offline:'+n);
      },target);
      assert.equal(await tab.evaluate(()=>localStorage.draft),'unfinished');
    }
    unavailable=true;
    const response=await tab.goto(url+'/read/');
    assert(response.fromServiceWorker());
    assert.equal(await tab.locator('h1').innerText(),'Страница не загрузилась');
    assert(await tab.evaluate(async()=>{try{await fetch('/read/',{method:'POST',body:'test'}); return false;}catch{return true;}}));
    for(const path of ['/api/return','/login','/checkout','/read/?key=private']){
      const other=await ctx.newPage();
      await assert.rejects(other.goto(url+path,{timeout:5000}),/net::ERR_/);
      await other.close();
    }
    unavailable=false;
    await tab.getByRole('link').click();
    await tab.getByText('Online').waitFor();
    assert.equal(tab.url(),url+'/read/');
    console.log('PASS controller, live 503, v1 → v2 → v1, draft and foreign cache, offline, POST, exclusions, retry');
  } finally {await ctx.close(); server.close(); server.closeAllConnections();}
}
