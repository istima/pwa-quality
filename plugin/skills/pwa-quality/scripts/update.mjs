// Node 20+ and a caller-owned Playwright Chromium browser. Use trusted,
// disposable loopback fixtures with synthetic records and no outside network.
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {isDeepStrictEqual} from 'node:util';

function check(ok, reason) {
  if (!ok) throw new Error(reason);
}

function label(value) {
  return typeof value === 'string' && value.length > 0 && value === value.trim();
}

function rows(value, key) {
  const ids = new Set();
  check(Array.isArray(value) && value.length, 'No ' + key + ' records to verify');
  for (const item of value) {
    check(label(item?.id) && !ids.has(item.id) &&
      Object.entries(item).some(([k,v]) => k !== 'id' && v != null && v !== ''),
      'Missing fields or duplicate ID in ' + key + ' records');
    ids.add(item.id);
  }
  return structuredClone(value).sort((a,b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

function snapshot(data, build, expected, offline = false) {
  check(data?.build === build, offline ? 'Wrong offline build' : 'Wrong running build');
  const state = {};
  for (const key of ['saved','pending']) {
    state[key] = rows(data[key],key);
    check(!expected || isDeepStrictEqual(state[key],expected[key]), 'Changed ' + key + ' records');
  }
  return state;
}

async function open(ctx, url, offline = false) {
  const page = await ctx.newPage();
  const response = await page.goto(url.href,{waitUntil:'domcontentloaded'});
  check(response?.ok() && page.url() === url.href && !response.request().redirectedFrom(),
    'Expected the original launch URL');
  if (offline) check(response.fromServiceWorker(), 'Offline document bypassed the worker');
  return page;
}

// Read the fixture's actual published manifest independently of the adapter
// and any stale worker cache. The original launch path must work throughout.
async function identity(page, entry) {
  const links = page.locator('link[rel~="manifest"]');
  check(await links.count() === 1, 'Expected one manifest');
  const url = new URL(await links.evaluate(el => el.href));
  check(url.origin === entry.origin && !url.username && !url.password, 'Manifest must be local');
  const response = await fetch(url,{redirect:'error',signal:AbortSignal.timeout(5000)});
  check(response.ok, 'Manifest unavailable');
  const manifest = await response.json();
  check(label(manifest.start_url), 'Missing launch URL');
  check(manifest.id == null || typeof manifest.id === 'string', 'Invalid manifest identity');
  check(['standalone','minimal-ui','fullscreen'].includes(manifest.display),'Expected an app display mode');
  const start = new URL(manifest.start_url,url);
  const id = manifest.id == null || manifest.id === '' ? new URL(start) : new URL(manifest.id,start.origin);
  id.hash = '';
  const scope = manifest.scope == null ? new URL('./',start) : new URL(manifest.scope,url);
  check([start,id,scope].every(u => u.origin === entry.origin && !u.username && !u.password)
    && start.pathname.startsWith(scope.pathname) && entry.pathname.startsWith(scope.pathname),
    'Invalid manifest identity or scope');
  return {id:id.href,start:start.href,scope:scope.pathname,display:manifest.display};
}

// Await each asynchronous predicate explicitly. A pending Promise is truthy.
export async function waitForWorker(page, state) {
  check(['active','controlled','waiting'].includes(state),'Unknown worker state');
  const end = Date.now() + 15000;
  do {
    const match = await page.evaluate(async wanted => {
      const reg = await navigator.serviceWorker?.getRegistration();
      if (!reg || reg.active?.state !== 'activated') return false;
      if (wanted === 'waiting') return reg.waiting?.state === 'installed';
      return wanted === 'active' || navigator.serviceWorker.controller === reg.active;
    },state);
    if (match) return;
    await delay(75);
  } while (Date.now() < end);
  throw new Error('Worker did not reach state ' + state);
}

async function worker(page) {
  await waitForWorker(page,'controlled');
  return page.evaluate(async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    return {script:reg.active.scriptURL, scope:reg.scope};
  });
}

// The canaries are unrelated to application records. Resetting local data or
// deleting every cache to "fix" the update must fail even if rows reappear.
async function continuity(page, token, seed = false) {
  const intact = await page.evaluate(async ({token,seed}) => {
    const key = location.origin + '/' + token;
    if (seed) {
      localStorage.setItem(token,token);
      await (await caches.open(token)).put(key,new Response(token));
    }
    const hit = await caches.match(key,{cacheName:token});
    return localStorage.getItem(token) === token && await hit?.text() === token;
  },{token,seed});
  check(intact,'Profile reset or unrelated cache lost');
}

export async function verifyUpdate(browser, entry, adapter) {
  let url = new URL(entry);
  check(url.protocol === 'http:' && ['127.0.0.1','localhost','[::1]'].includes(url.hostname)
    && !url.username && !url.password && !url.search && !url.hash, 'Use a clean loopback test URL');
  const {from,to} = adapter;
  check(label(from) && label(to) && from !== to, 'Require two distinct release IDs');
  for (const key of ['seed','edit','draft','finish','publish','read','offline','stopOrigin','resumeOrigin']) {
    check(typeof adapter[key] === 'function','Missing update adapter method ' + key);
  }
  for (const key of ['offlineBuild','interrupt','observe','revise']) {
    check(adapter[key] === undefined || typeof adapter[key] === 'function','Invalid update adapter method ' + key);
  }
  const offlineBuild = build => adapter.offlineBuild ? adapter.offlineBuild(build) : build;
  const shells = new Map([from,to].map(build => [build,offlineBuild(build)]));
  check([...shells.values()].every(label),'Define both offline builds');
  // Playwright routing disables the HTTP cache. Leave it enabled so real
  // cache headers, obsolete bundles and a stale manifest can affect the run.
  const ctx = await browser.newContext({serviceWorkers:'allow',baseURL:url.origin,
    proxy:{server:'http://127.0.0.1:1',bypass:url.hostname}});
  const token = 'neighbor-' + randomUUID();
  const transitions = [];
  let restore = false;
  try {
    ctx.setDefaultTimeout(15000);
    const initial = await open(ctx,url);
    const manifest = await identity(initial,url);
    // Use the original icon's declared target, including any public locale.
    if (manifest.start !== url.href) {
      url = new URL(manifest.start);
      const launch = await initial.goto(url.href,{waitUntil:'domcontentloaded'});
      check(launch?.ok() && initial.url() === url.href && !launch.request().redirectedFrom(),
        'Original manifest start URL failed');
    }
    await adapter.seed(initial);
    let expected = snapshot(await adapter.read(initial),from);
    await continuity(initial,token,true);
    await waitForWorker(initial,'active');
    await initial.close();
    let editor = await open(ctx,url);
    const registration = await worker(editor);

    async function verify(page, build, offline = false) {
      const state = offline ? await adapter.offline(page) : await adapter.read(page);
      snapshot(state,offline ? shells.get(build) : build,expected,offline);
      check(page.url() === url.href && isDeepStrictEqual(await worker(page),registration),
        'Launch or worker registration changed');
      if (!offline) check(isDeepStrictEqual(await identity(page,url),manifest),'Manifest identity changed');
      await continuity(page,token);
    }
    await verify(editor,from);

    async function coldStart(build) {
      check(ctx.pages().length === 0,'Unexpected window still open');
      try {
        await adapter.stopOrigin();
        const reachable = await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(3000)})
          .then(() => true,() => false);
        check(!reachable,'Origin still responds during offline check');
        await ctx.setOffline(true);
        const cold = await open(ctx,url,true);
        await verify(cold,build,true);
        await cold.close();
      } finally {
        try { await adapter.resumeOrigin(); } finally { await ctx.setOffline(false); }
      }
      editor = await open(ctx,url);
      await verify(editor,build);
    }

    async function stage(previous, build, interrupted = false) {
      const priorDraft = await adapter.draft(editor);
      await adapter.edit(editor);
      const draft = await adapter.draft(editor);
      check(typeof draft === 'string' && draft.trim() && draft !== priorDraft, 'Missing unsaved draft');
      const witness = await editor.evaluateHandle(async observeFailure => {
        const reg = await navigator.serviceWorker.getRegistration();
        const state = {doc:document, reg, controller:navigator.serviceWorker.controller, active:reg.active, failed:false};
        if (observeFailure) reg.addEventListener('updatefound', () => {
          const next = reg.installing;
          next?.addEventListener('statechange', () => {
            if (next.state === 'redundant') state.failed = true;
          });
        },{once:true});
        return state;
      },interrupted);
      restore = true;
      if (interrupted) await adapter.interrupt(build);
      else await adapter.publish(build);
      restore = interrupted || build !== from;
      const second = await open(ctx,url);
      if (interrupted) {
        // A broken install must really be observed. A no-op outage cannot pass.
        await editor.waitForFunction(state => state.failed,witness);
      } else if (adapter.observe) await adapter.observe(second,build);
      // A newly opened tab can still be running the prior app while a
      // worker waits. Neither version may lose data during the transition.
      const concurrent = await adapter.read(second);
      check([previous,build].includes(concurrent?.build),'Unknown running build in the second window');
      snapshot(concurrent,concurrent.build,expected);
      await second.close();
      const observed = await witness.evaluate(async ({doc,reg,controller,active}) => ({
        sameDocument:doc === document && reg === await navigator.serviceWorker.getRegistration(),
        sameWorker:controller === navigator.serviceWorker.controller && active === reg.active
      })).catch(() => null);
      await witness.dispose();
      check(observed?.sameDocument,'Editing document or worker registration was replaced');
      check(observed.sameWorker,'Worker took over while the draft was open');
      check(await adapter.draft(editor) === draft,'Unsaved draft lost during update');
      snapshot(await adapter.read(editor),previous,expected);
      await continuity(editor,token);
      await adapter.finish(editor);
      await editor.close();
      check(ctx.pages().length === 0,'Unexpected window still open');
    }

    if (adapter.interrupt) {
      await stage(from,to,true);
      await adapter.publish(from);
      restore = false;
      await coldStart(from);
    }
    for (const [previous,build] of [[from,to],[to,from]]) {
      await stage(previous,build);
      const online = await open(ctx,url);
      await verify(online,build);
      await online.close();
      await coldStart(build);
      transitions.push({from:previous,to:build,offlineBuild:shells.get(build),draftPreserved:true,
        saved:expected.saved.length,pending:expected.pending.length,offline:true,reopenedOnline:true});
      if (build === to && adapter.revise) {
        // Expected rows come from the test plan, independently of read().
        const revised = snapshot(await adapter.revise(editor),to);
        check(!isDeepStrictEqual(revised.saved,expected.saved),'No saved edit on the new build');
        expected = revised;
        await verify(editor,to);
      }
    }
    return {passed:true,transitions,profileRetained:true,manifestStable:true,workerRegistrationStable:true,
      browser:browser.version(),scope:'Isolated browser profile and local fixture only',
      osInstall:'not-tested',interruptedUpdate:adapter.interrupt ? 'recovered' : 'not-tested',
      newBuildEdit:adapter.revise ? 'retained' : 'not-tested',serverReplay:'not-tested'};
  } finally {
    try { await ctx.close(); } finally { if (restore) await adapter.publish(from); }
  }
}
