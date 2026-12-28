# Engineering and release verification

Record when you checked the sources for the target OS and framework versions. Refresh guidance before a release.

## Audit the deployed entry before choosing a stack

- Preserve manifest identity, registration URL, existing scopes, client storage, drafts and worker ownership. Check canonical HTTPS origin, subpath base, locale routing, redirects, CDN headers and CSP on sign-in and public pages. Test the production build at its actual mount path. A successful local dev server can omit worker registration.
- Use `python3 scripts/audit.py URL --json` on a trusted operator-approved public URL. This runs same-origin anonymous GETs, including referenced assets and a permitted launch. It has no login and no JavaScript. It skips sensitive-looking paths, unfamiliar queries, oversize and cross-origin resources. It cannot determine what a GET does. Never expose as a service for arbitrary URLs. Exit 1 identifies a failed check, 2 a usage error. Use `--strict` for exit 3 on any skipped static check without a failure. Read `incomplete` and `skipped`. Runtime is always a separate manual check. The `observations.entry_headers` fields record whether the final response carried enforced or report-only CSP, HSTS and nosniff. Presence alone cannot establish policy effectiveness. Apply the [security review](security.md) to the actual release. Link a manifest in the document head on entry routes. A browser can still provide a generic shortcut when the site's manifest is absent.
- Use the [browser probe](../scripts/probe.mjs) with an existing Playwright Chromium browser. Call `await probe(browser, 'https://example.org/', {offline:true})` from a Node module importing its named export. The probe runs site scripts in a fresh profile with downloads disabled. It blocks routed non-GET requests and cross-origin navigations. Redirects, workers and third-party subresources can still contact other hosts. For untrusted content use a network-isolated local fixture. Read `webInstallAvailable` as API availability only. Check the linked manifest ID separately. Neither that field nor `trustedPromptObserved` proves installation. Use an isolated build for mutating or sensitive flows. The width is a viewport, not hardware emulation. The offline test repeats only the approved entry after worker readiness. Browser emulation can leave worker requests online. Verify the exact start URL, fresh window and useful content with a disconnected test origin. A page supplied by a worker can still be a login, error or blank shell. A Chromium private context can report in-incognito and suppress prompts. Recheck outside private mode on a test profile. The probe never installs anything.
- Plain HTML needs the manifest link, icons, theme and launch handler. Vite projects can adjust the existing generated worker or provide their own worker via the build plugin. For Next.js check the metadata route or a stable static manifest, public assets and client boundary. Keep framework data, server components, prefetches and middleware responses out of unreviewed runtime caches. Avoid adding a second worker at the same scope. Use framework documentation for the pinned version. [Vite PWA](https://vite-pwa-org.netlify.app/guide/service-worker-strategies-and-behaviors) · [Next.js PWA guide](https://nextjs.org/docs/app/guides/progressive-web-apps) · [Serwist](https://serwist.pages.dev/docs/next/getting-started)

## Launch contract

Example for one new product mounted under /reader/. Replace every example route and name, create reviewed art, and check file contents. Serve the manifest as application/manifest+json. Keep id stable when changing a start URL. Relative id resolution differs from relative start_url resolution. Keep identifiers free of campaign, account, health or purchase data. Scope uses path prefixes, so a trailing slash matters. The service worker has its own scope.

```html
<link rel="manifest" href="/reader/app.webmanifest">
<link rel="apple-touch-icon" sizes="180x180" href="/reader/touch.png">
<meta name="theme-color" content="#faf8f4">
```

```json
{
  "id": "/reader/", "name": "Field Reader", "short_name": "Reader",
  "start_url": "/reader/saved/", "scope": "/reader/", "display": "standalone",
  "lang": "en", "background_color": "#faf8f4", "theme_color": "#faf8f4",
  "icons": [
    {"src": "192.png", "sizes": "192x192", "type": "image/png", "purpose": "any"},
    {"src": "512.png", "sizes": "512x512", "type": "image/png", "purpose": "any"},
    {"src": "mask.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable"}
  ]
}
```

PNG sizes above are conservative portability targets, not a universal platform minimum. Verify decoding, transparency, actual home-screen size, masking and light/dark appearance. Keep key artwork inside the centered circle of radius 40% of the smaller dimension. Use `description` and representative screenshots when richer install UI adds value. Check installed deep links, unauthorized redirects, out-of-scope browser return and legacy icons. [MDN installability](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable) · [Maskable artwork](https://web.dev/articles/maskable-icon) · [App identity](https://developer.chrome.com/docs/capabilities/pwa-manifest-id)

## Offline contract

Installation and offline use are separate decisions. Start with an online-only launch when offline actions would mislead. For public fallback only, [offline-worker.js](../assets/offline-worker.js) and [offline.html](../assets/offline.html) are a tested pair for a dedicated **root origin**, separate from the subdirectory manifest example. Adapt routes, branding, locale, cache prefix and scope. In the isolated fixture, verify that only the anonymous static HTML response for /offline.html carries `X-Offline-Page: public-v1`. Without that header installation must fail. Check that the cache version changes with the fallback and that the script has no long-lived HTTP cache. A conflicting registration needs an ownership review. Record any production configuration gap for the release owner.

```js
if (isSecureContext && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js', {scope:'/', updateViaCache:'none'})
    .catch(() => { /* Keep online use available. Omit any offline-ready claim. */ });
}
```

| Traffic | Default behavior | Test |
|---|---|---|
| Explicit public navigation | Network, fallback only on fetch failure | Keep 401/404/503 and redirects intact |
| Versioned static assets | Allowlist, bound size, evict only owned obsolete versions | Storage denied, partial install, quota, rollback |
| API, auth, return URLs, keys, ads, consent, payment, personal pages | Network only. No broad shell handler | Test both fetch and full navigation, including GET OAuth returns |
| Writes and form submissions | No implicit queue or retry | Drop connection mid-submit. Reconcile receipt before another attempt |
| Offline user work, only if essential | Explicit local data model with opt-in, version, conflict policy, quota, removal and recovery | Logout across windows, switched user, two edits, eviction, revoked access and migration |

Any queued action needs a server idempotency key, owner binding, expiry, cancellation, conflict handling, a visible pending/failed state and safe reconnect. Do not treat navigator.onLine as proof of server availability. Avoid indiscriminate cache eviction or clearing site data during repair.

## Acceptance and rollback

1. Record revision, target build and host. Test normal, private and storage-denied contexts. Recheck pre-existing installs before changing origin, scope or id. Verify old redirects and callback targets. Test iPhone Safari, Android Chrome and the primary desktop browser on actual supported devices, including an embedded browser handoff when relevant.
2. Run the completed task twice from a clean state. Capture install, decline, later help, standalone, keyboard return, narrow layout, large text, translated strings, safe areas, native back, payment cancel/success and reopen. Test a fresh app process, flaky network and actual offline entry. Inspect stored responses for personal content. Check file type and text on errors.
3. Compare size, p75 LCP, INP and CLS on first and repeat use, slow connections, low memory and disabled storage. Separate lab timings from actual field results. [Lighthouse PWA checks are deprecated](https://developer.chrome.com/docs/lighthouse/pwa/installable-manifest/).
4. Use the [two-release browser exercise](updates.md). Stage v1 → v2 with an unsaved draft and two windows. New content must wait or use a reviewed user-directed update. Do not force skipWaiting or reload during edits. Confirm v2 on reopen and v1 rollback with an unaffected neighboring cache. Retain previous content-hashed assets, identifier and compatible data migrations. A reverted server alone may leave old workers active. Rehearse recovery in the isolated fixture at the original script URL. Verify activation, intact data and a way for the release owner to pause promotion. [Worker lifecycle](https://web.dev/articles/service-worker-lifecycle)
5. Record results individually as passed, failed, not run or out of scope with grounds. Name an owner and stop condition for staged release. An isolated test cannot authorize production. Recheck real telemetry after the first full window.

## Release regression check

On an approved public test origin, pass an existing Chromium instance to the named export in [probe.mjs](../scripts/probe.mjs). This example expects a cached shell and a public JSON fixture served by the network. Replace both expectations with reviewed paths and status codes. Test across upgrades after the previous tab closes. A browser routing rule cannot restrict every worker-initiated request. Use an isolated origin without credentials or real transactions.

~~~js
const result = await verifyRelease(browser, 'http://127.0.0.1:4173/', [
  {path:'/', status:200, mime:'text/html', viaWorker:true},
  {path:'/fixtures/public.json', status:200, mime:'application/json', viaWorker:false}
])
if (!result.passed) throw new Error('Unexpected route behavior')
~~~

A worker becoming ready does not imply control over the initial tab. Use a new navigation under an activated controller. Redirects, unsupported browsers and lack of readiness need separate investigation. Verify the exact new entry bytes after switching a site. An unchanged manifest can succeed while the old process still serves HTML. Keep older hashed assets available, test the release in both directions and never clear user state to force an update.
