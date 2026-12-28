// Pass an existing Playwright Chromium Browser. Every run uses an isolated,
// ephemeral profile. No installation, synthetic prompt, writes or login.
export async function probe(browser, entry, {offline = false, width = 390} = {}) {
  const start = new URL(entry);
  if (start.username || start.password || start.search || start.hash ||
      !(start.protocol === 'https:' || (start.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(start.hostname))))
    throw new Error('Use a clean public HTTPS URL or a loopback test page');
  const ctx = await browser.newContext({viewport:{width, height:844}, serviceWorkers:'allow', acceptDownloads:false});
  try {
    // Guard page-driven navigations. Worker traffic and redirects still require network isolation.
    await ctx.route('**/*', route => {
      const request = route.request();
      if (request.method() !== 'GET') return route.abort();
      if (request.isNavigationRequest() && new URL(request.url()).origin !== start.origin)
        return route.abort();
      return route.continue();
    });
    const page = await ctx.newPage();
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Page.enable');
    await page.addInitScript(() => {
      window.__pwaTrustedPrompt = false;
      window.addEventListener('beforeinstallprompt', e => {
        if (e.isTrusted) window.__pwaTrustedPrompt = true;
      }, {capture:true});
    });
    const res = await page.goto(start.href, {waitUntil:'domcontentloaded',timeout:35000});
    if (new URL(page.url()).origin !== start.origin) throw new Error('Cross-origin landing. Check target first');
    await page.waitForLoadState('load', {timeout:12000}).catch(()=>{});
    const manifest = await page.locator('link[rel~=manifest]').count();
    if (manifest) {
      await page.waitForFunction(() => window.__pwaTrustedPrompt, null, {timeout:5500}).catch(()=>{});
    }
    const workerReady = await page.evaluate(async () => {
      if (!('serviceWorker' in navigator) || !(await navigator.serviceWorker.getRegistrations()).length) return false;
      return Promise.race([navigator.serviceWorker.ready.then(()=>true), new Promise(ok=>setTimeout(()=>ok(false),25000))]);
    });
    const details = await page.evaluate(async () => ({
      secure: isSecureContext, standalone: matchMedia('(display-mode: standalone)').matches,
      webInstallAvailable: window.top === window && isSecureContext && typeof navigator.install === 'function',
      trustedPromptObserved: window.__pwaTrustedPrompt === true,
      controlled: !!navigator.serviceWorker?.controller,
      registrations: 'serviceWorker' in navigator ? (await navigator.serviceWorker.getRegistrations()).length : null,
      cacheCount: 'caches' in self ? (await caches.keys()).length : null,
      horizontalOverflow: document.documentElement.scrollWidth > innerWidth + 1
    }));
    const errors = await cdp.send('Page.getInstallabilityErrors')
      .then(r => r.installabilityErrors.map(e => e.errorId)).catch(()=>null);
    const report = {origin:start.origin, browser:browser.version(), width, status:res?.status(), manifest,
      ...details, workerReady, chromiumErrors:errors, offlineEntry:'not-tested', osInstall:'not-tested'};
    if (offline && workerReady) {
      // Operator approved replay of this public entry. No crawling of links or start_url.
      const fresh = await ctx.newPage();
      await page.close();
      await ctx.setOffline(true);
      try {
        const revisit = await fresh.goto(start.href, {waitUntil:'domcontentloaded',timeout:10000});
        await fresh.waitForFunction(() => !!document.body?.innerText.trim(), null, {timeout:4000}).catch(()=>{});
        report.offlineEntry = {status:revisit?.status(), viaWorker:revisit?.fromServiceWorker(),
          visibleText:!!(await fresh.locator('body').innerText({timeout:2000})).trim()};
      } catch { report.offlineEntry = 'unavailable'; }
      finally { await ctx.setOffline(false); }
    }
    return report;
  } finally { await ctx.close(); }
}

// Regression check on an operator-selected public fixture. Select only inert,
// same-origin GET documents. Never supply a real sign-in, payment or callback.
export async function verifyRelease(browser,entry,routes) {
  const start=new URL(entry);
  if(start.username||start.password||start.search||start.hash||
    !(start.protocol==='https:' || (start.protocol==='http:' && ['localhost','127.0.0.1','[::1]'].includes(start.hostname))))
    throw new Error('Expected a clean public HTTPS entry or loopback');
  if(!Array.isArray(routes)||!routes.length)throw new Error('Specify approved routes');
  for(const item of routes) {
    if(typeof item?.path!=='string'||!/^\/(?!\/)[a-zA-Z0-9_./~-]*$/.test(item.path)||
      new URL(item.path,start).pathname!==item.path||!Number.isInteger(item.status)||item.status<200||item.status>599||
      typeof item.mime!=='string'||!item.mime.includes('/')||typeof item.viaWorker!=='boolean')
      throw new Error('Invalid route expectation');
  }
  const ctx=await browser.newContext({serviceWorkers:'allow'});
  try {
    await ctx.route('**/*',route=>{
      const req=route.request();
      if(req.method()!=='GET'||new URL(req.url()).origin!==start.origin)return route.abort();
      if(req.isNavigationRequest() && req.redirectedFrom())return route.abort();
      return route.continue();
    });
    const page=await ctx.newPage();
    const response=await page.goto(start.href,{waitUntil:'domcontentloaded'});
    if(!response?.ok()||page.url()!==start.href)throw new Error('Unexpected release entry');
    await page.evaluate(async()=>{
      if(!navigator.serviceWorker)throw new Error('Worker unsupported');
      await Promise.race([navigator.serviceWorker.ready,
        new Promise((_,reject)=>setTimeout(()=>reject(new Error('No ready worker')),30000))]);
    });
    const observations=[];
    for(const item of routes){
      const test=await ctx.newPage();
      try{
        await test.goto(start.href,{waitUntil:'domcontentloaded'});
        if(!await test.evaluate(()=>navigator.serviceWorker.controller?.state==='activated'))
          throw new Error('Missing active controller');
        const url=new URL(item.path,start).href;
        const hit=await test.goto(url,{waitUntil:'commit'});
        if(!hit||hit.url()!==url)throw new Error('Unexpected navigation');
        const status=hit.status(), viaWorker=hit.fromServiceWorker();
        const mime=(hit.headers()['content-type']||'').split(';')[0].trim().toLowerCase();
        observations.push({path:item.path,status,mime,viaWorker,
          passed:status===item.status&&mime===item.mime.toLowerCase()&&viaWorker===item.viaWorker});
      }finally{await test.close()}
    }
    return {passed:observations.every(item=>item.passed),observations};
  }finally{await ctx.close()}
}
