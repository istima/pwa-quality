// Playwright, Node 20+. Only run with a disposable local test origin, synthetic
// content and a reviewed adapter. No account access or storage introspection.
import { isDeepStrictEqual } from 'node:util';

function ensure(condition, message) {
  if (!condition) throw new Error(message);
}

function local(url) {
  const u=new URL(url);
  ensure(u.protocol==='http:' && ['127.0.0.1','localhost','[::1]'].includes(u.hostname) &&
    !u.username && !u.password && !u.search && !u.hash, 'Use an isolated loopback fixture');
  return u;
}

async function context(browser,url) {
  const ctx=await browser.newContext({baseURL:url.origin,viewport:{width:390,height:844},serviceWorkers:'allow'});
  try {
    await ctx.route('**/*',route=>{
      const {origin}=new URL(route.request().url());
      return origin===url.origin ? route.continue() : route.abort();
    });
    if(ctx.routeWebSocket) await ctx.routeWebSocket('**/*',socket=>socket.close());
    return ctx;
  } catch(error) { await ctx.close(); throw error; }
}

async function open(ctx,url,offline=false) {
  const page=await ctx.newPage();
  const res=await page.goto(url.href,{waitUntil:'domcontentloaded',timeout:20000});
  ensure(res?.ok() && page.url()===url.href,'Unexpected entry');
  if(offline) ensure(res.fromServiceWorker(),'Offline document did not come from the worker');
  return page;
}

function checkRows(rows) {
  ensure(Array.isArray(rows),'Expected a normalized list');
  for(const item of rows) {
    ensure(typeof item?.id==='string' && item.id.trim() && Object.keys(item).length>1,
      'Include stable IDs and meaningful fields');
  }
  ensure(new Set(rows.map(item=>item.id)).size===rows.length,'Duplicate local ID');
  return structuredClone(rows);
}

// read() returns canonical, sorted, privacy-filtered synthetic rows with content,
// language, scheduling state and stable IDs. It must not read the source file.
export async function verifyTransfer(browser,url,{seed,read,download,restore,seedTarget}) {
  const u=local(url);
  const source=await context(browser,u);
  try {
    const a=await open(source,u);
    await seed(a);
    const original=checkRows(await read(a));
    ensure(original.length>0,'Source fixture is empty');
    const file=await download(a);
    ensure(file!=null,'Missing transfer');
    const target=await context(browser,u);
    try {
      const b=await open(target,u);
      ensure(checkRows(await read(b)).length===0,'Target must start empty');
      if(seedTarget) await seedTarget(b);
      const prior=checkRows(await read(b));
      ensure(prior.length>0 || !seedTarget,'No local conflict fixture');
      const expected=new Map([...original,...prior].map(item=>[item.id,item]));
      ensure(expected.size>prior.length,'Need at least one new item');
      for(let i=0;i<2;i++){
        await restore(b,file);
        await b.reload({waitUntil:'domcontentloaded'});
        const actual=checkRows(await read(b));
        ensure(actual.length===expected.size && actual.every(item=>isDeepStrictEqual(expected.get(item.id),item)),
          'Transfer lost data, changed an existing record or created a duplicate');
      }
      await a.reload({waitUntil:'domcontentloaded'});
      ensure(isDeepStrictEqual(original,checkRows(await read(a))),'Source changed during transfer');
      return {passed:true,source:original.length,existing:prior.length,after:expected.size,attempts:2};
    } finally { await target.close(); }
  } finally { await source.close(); }
}

// stopOrigin must actually make the test server unreachable while preserving
// its state. resumeOrigin restores it. The fixture owns cleanup even on failure.
export async function verifyOfflineTask(browser,url,adapter) {
  const u=local(url);
  const ctx=await context(browser,u);
  let paused=false;
  try {
    const initial=await open(ctx,u);
    await adapter.seed(initial);
    await initial.evaluate(async()=>{
      if(!navigator.serviceWorker)throw new Error('No service worker');
      await Promise.race([navigator.serviceWorker.ready,
        new Promise((_,fail)=>setTimeout(()=>fail(new Error('No active worker')),20000))]);
    });
    await initial.close();
    paused=true;
    await adapter.stopOrigin();
    const reachable=await fetch(u,{redirect:'manual',signal:AbortSignal.timeout(3000)}).then(()=>true,()=>false);
    ensure(!reachable,'Origin still answers. Do not rely on an offline toggle alone');
    await ctx.setOffline(true);
    const cold=await open(ctx,u,true);
    const before=await adapter.read(cold);
    ensure(isDeepStrictEqual(before,adapter.initial) && before!=null,'Missing offline data');
    await adapter.act(cold);
    ensure(adapter.expected!=null&&!isDeepStrictEqual(adapter.expected,before),'Define a meaningful change');
    ensure(isDeepStrictEqual(await adapter.read(cold),adapter.expected),'Action was not applied');
    await cold.close();
    const again=await open(ctx,u,true);
    ensure(isDeepStrictEqual(await adapter.read(again),adapter.expected),'Result disappeared on reopen');
    await adapter.resumeOrigin();
    paused=false;
    await ctx.setOffline(false);
    await adapter.reconnect(again);
    ensure(isDeepStrictEqual(await adapter.read(again),adapter.expected),'Result lost after reconnect');
    return {passed:true,coldStarts:2,taskSurvived:true};
  } finally {
    try { if(paused) await adapter.resumeOrigin(); } finally { await ctx.close(); }
  }
}

// The fixture deliberately commits the first request but discards the reply.
// Inspect authoritative state, not the client's optimistic success message.
export async function verifyReplay({submit,inspect,expected}) {
  ensure(typeof expected?.id==='string' && expected.id.length>0 && Object.keys(expected).length>1,
    'Define an authoritative receipt and its business effect');
  ensure((await inspect()).length===0,'Use an empty dedicated ledger');
  const lost=await submit({id:expected.id,loseReply:true});
  ensure(lost==='unknown','The first reply was not lost');
  for(let i=0;i<3;i++){
    if(i) ensure(await submit({id:expected.id,loseReply:false})==='confirmed','Retry was not reconciled');
    ensure(isDeepStrictEqual(await inspect(),[expected]),'Missing or duplicate commit, or effect changed');
  }
  return {passed:true,commits:1,attempts:3};
}
