// Node 20+, a caller-owned Playwright browser and a disposable loopback origin.
// The broken variants exercise the verifier. Never deploy this test fixture.
import {createServer} from 'node:http';
import {once} from 'node:events';
import {verifyUpdate,waitForWorker} from '../scripts/update.mjs';

function notebook(build, fault) {
  return `<!doctype html><html lang="en"><meta charset="utf-8">
  <title>Travel notebook</title><link rel="manifest" href="/manifest.webmanifest">
  <h1>Travel notebook</h1><small id="build">${build}</small>
  <p>Saved note <output id="saved"></output></p>
  <p>Waiting to sync <output id="pending"></output></p>
  <label>Note <input disabled></label>
  <button id="save">Save locally</button><button id="discard">Discard draft</button>
  <script>
    const field = document.querySelector('input');
    const issue = '${fault}';
    if (issue==='takeover') navigator.serviceWorker.addEventListener('controllerchange', () => {
      document.documentElement.dataset.switched = 'yes';
    });
    if (navigator.onLine) navigator.serviceWorker.register('/sw.js', {updateViaCache:'none'});
    const db = indexedDB.open('notebook', 1);
    db.onupgradeneeded = () => db.result.createObjectStore('entries');
    db.onsuccess = () => {
      function render(save) {
        const tx = db.result.transaction('entries', 'readwrite');
        const store = tx.objectStore('entries');
        if (save) {
          store.put({id:'note-1', text:field.value}, 'saved');
          store.put({id:'job-1', text:field.value}, 'pending');
        }
        if (issue === 'overwrite') store.put({id:'note-1', text:'Lost edit'}, 'saved');
        if (issue === 'drop-pending') store.delete('pending');
        const reads = ['saved','pending'].map(key => [key, store.get(key)]);
        tx.oncomplete = () => {
          for (const [key, row] of reads) {
            const el = document.getElementById(key);
            el.dataset.id = row.result?.id || '';
            el.textContent = row.result?.text || '';
          }
          field.disabled = false;
          if (save) field.value = '';
        };
      }
      document.querySelector('#save').onclick = () => render(true);
      document.querySelector('#discard').onclick = () => { field.value = ''; };
      render(false);
    };
    addEventListener('storage', e => {
      if (e.key === 'reset') { field.value = ''; localStorage.cleared = 'yes'; }
    });
    if (issue === 'draft-loss') localStorage.reset = 'yes';
    if (issue === 'reset-profile') {
      for (const k of Object.keys(localStorage)) if (k.startsWith('neighbor-')) localStorage.removeItem(k);
    }
  </script></html>`;
}

function worker(shell, takeover) {
  return `const cacheName = 'notebook-${shell}';
    ${takeover ? "self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));" : ''}
    self.addEventListener('install', event => event.waitUntil(
      caches.open(cacheName).then(cache => cache.add('/reader'))
    ));
    self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
    self.addEventListener('fetch', event => {
      if (event.request.mode === 'navigate') {
        event.respondWith(fetch(event.request).catch(() => caches.match('/reader', {cacheName})));
      }
    });`;
}

async function read(page) {
  await page.locator('input:enabled').waitFor();
  return page.evaluate(() => {
    function rows(key) {
      const el = document.getElementById(key);
      return el.dataset.id ? [{id:el.dataset.id, text:el.textContent}] : [];
    }
    return {build:document.querySelector('#build').textContent, saved:rows('saved'), pending:rows('pending')};
  });
}

export async function runExample(browser, scenario = 'normal') {
  const cases = ['normal','stable','stale','overwrite','drop-pending','draft-loss','stale-offline',
    'rollback-loss','reconnect-loss','identity','reset-profile','takeover'];
  if (!cases.includes(scenario)) throw new Error('Unknown example');
  const stable = scenario === 'stable';
  let interrupted = false;
  let release = 'v1', rollback = false, resumed = false;
  const server = createServer((req, res) => {
    res.setHeader('Cache-Control','no-store');
    const shell = interrupted ? 'incomplete' : stable ? 'reader-v1' : release;
    const changed = release === 'v2';
    const loseData = (rollback && scenario==='rollback-loss') || (resumed && scenario==='reconnect-loss');
    switch (req.url) {
      case '/sw.js':
        res.setHeader('Content-Type','text/javascript');
        return res.end(worker(shell,changed && scenario==='takeover'));
      case '/manifest.webmanifest':
        res.setHeader('Content-Type','application/manifest+json');
        return res.end(JSON.stringify({name:'Travel notebook',start_url:stable ? '/?locale=en' : '/',scope:'/',display:'standalone',
          id:changed && scenario==='identity' ? '/other' : '/'}));
      case '/reader':
        if (interrupted) return res.writeHead(503).end();
        res.setHeader('Content-Type','text/html');
        return res.end(notebook(scenario==='stale-offline' ? 'v1' : shell, ''));
      case '/?locale=en':
      case '/':
        res.setHeader('Content-Type','text/html');
        return res.end(notebook(scenario==='stale' ? 'v1' : release, loseData ? 'overwrite' : changed ? scenario : ''));
      default:
        res.writeHead(404).end();
    }
  });
  async function listen(port) {
    server.listen(port,'127.0.0.1');
    await once(server,'listening');
  }
  async function stopOrigin() {
    if (!server.listening) return;
    const closed = once(server,'close');
    server.close();
    server.closeAllConnections();
    await closed;
  }
  await listen(0);
  try {
    const port = server.address().port;
    return await verifyUpdate(browser, 'http://127.0.0.1:' + port + '/', {
      from:'v1', to:'v2', read, offline:read, stopOrigin,
      resumeOrigin() { resumed = true; return listen(port); },
      offlineBuild:build => stable ? 'reader-v1' : build,
      async seed(page) {
        await page.locator('input').fill('Catch the morning train');
        await page.locator('#save').click();
        await page.locator('#pending[data-id="job-1"]').waitFor();
      },
      edit:page => page.locator('input').fill('Buy a return ticket'),
      draft:page => page.locator('input').inputValue(),
      finish:page => page.locator('#discard').click(),
      // Fail one precache download before exposing the candidate.
      interrupt:scenario === 'normal' ? () => { interrupted = true; } : undefined,
      async revise(page) {
        const text = 'Take the evening train';
        await page.locator('input').fill(text);
        await page.locator('#save').click();
        await page.locator('#pending').filter({hasText:text}).waitFor();
        return {build:'v2',saved:[{id:'note-1',text}],pending:[{id:'job-1',text}]};
      },
      publish(build) {
        interrupted = false;
        rollback = release==='v2' && build==='v1';
        release = build;
      },
      async observe(page) {
        await read(page);
        if (scenario==='takeover') {
          await page.waitForFunction(() => document.documentElement.dataset.switched==='yes');
          return;
        }
        if (!stable) await waitForWorker(page,'waiting');
        if (scenario==='draft-loss') await page.waitForFunction(() => localStorage.cleared==='yes');
      }
    });
  } finally { await stopOrigin(); }
}
