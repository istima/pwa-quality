// A tiny test-only PWA with fake data. Browser is supplied by the caller.
import {createServer} from 'node:http';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import {verifyOfflineTask,verifyTransfer} from '../plugin/skills/pwa-quality/scripts/journey.mjs';

export default async function exercise(browser) {
 let disconnected=false;
 const html='<!doctype html><html lang="en"><title>Sample</title><button>Complete</button><output></output><script src="/app.js"></script>';
 const app=`navigator.serviceWorker.register("/worker.js");
 const show=()=>document.querySelector("output").textContent=localStorage.getItem("done")||"0";
 document.querySelector("button").onclick=()=>{localStorage.setItem("done","1");show()};show();`;
 const sw=`self.addEventListener("install",e=>e.waitUntil(caches.open("sample").then(c=>c.addAll(["/","/app.js"]))));
 self.addEventListener("fetch",e=>e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request))));`;
 const server=createServer((req,res)=>{
   if(disconnected)return res.destroy();
   res.setHeader('content-type',req.url==='/'?'text/html':'application/javascript');
   res.end(req.url==='/'?html:req.url==='/app.js'?app:sw);
 }).listen(0,'127.0.0.1');
 await once(server,'listening');
 try {
   const origin='http://127.0.0.1:'+server.address().port;
   const offline={seed:p=>p.locator('output').waitFor(),stopOrigin:()=>{disconnected=true},
     resumeOrigin:()=>{disconnected=false},read:async p=>{await p.waitForFunction(()=>!!document.querySelector('output').value);return p.locator('output').innerText()},
     act:p=>p.getByText('Complete').click(),initial:'0',expected:'1',reconnect:p=>p.reload()};
   assert.equal((await verifyOfflineTask(browser,origin,offline)).coldStarts,2);
   await assert.rejects(verifyOfflineTask(browser,origin,{...offline,act:async()=>{}}),/not applied/);
   assert.equal(disconnected,false);
   const source=[{id:'x',meaning:'first',lang:'en',due:3},{id:'y',meaning:'second',lang:'de',due:7}];
   const read=p=>p.evaluate(()=>JSON.parse(localStorage.getItem('items')||'[]'));
   const write=(p,rows)=>p.evaluate(items=>localStorage.setItem('items',JSON.stringify(items)),rows);
   const adapter={seed:p=>write(p,source),read,download:read,restore:async(p,file)=>{
     const merged=new Map([...file,...await read(p)].map(row=>[row.id,row]));
     await write(p,[...merged.values()])}};
   assert.equal((await verifyTransfer(browser,origin,adapter)).after,2);
   const conflict={...adapter,seedTarget:p=>write(p,[{id:'x',meaning:'local edit',lang:'en',due:6}])};
   assert.equal((await verifyTransfer(browser,origin,conflict)).existing,1);
   await assert.rejects(verifyTransfer(browser,origin,{...conflict,restore:write}),/changed/);
   console.log('PASS two offline starts, failed-action control, isolated transfer, conflict and destructive control');
 } finally {server.closeAllConnections();server.close()}
}
