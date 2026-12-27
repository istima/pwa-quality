# Update a PWA without reinstalling

Start with the version people already use. Save a synthetic record, leave one change pending and keep a second edit unsaved. The original home screen icon should open the new release. Check the actual content after reopening, going offline, reconnecting and rolling back. Count each target device separately.

## Try a working example

Use Node.js 20+ and the project's Playwright Chromium browser. In a test module, change the import path to the location of the [included example](../assets/update-example.mjs). It starts a disposable notebook on loopback. It closes its server and browser context when finished. The caller owns the browser.

```js
import {runExample} from './plugin/skills/pwa-quality/assets/update-example.mjs';

const result = await runExample(browser);
console.log(result);
```

The exercise saves a note in IndexedDB, interrupts one worker install, checks the old notebook offline, publishes a second build, edits the note and returns to the first build. It compares record IDs, content and pending writes. The unsaved draft must survive while a second window discovers the update. The test explicitly discards that temporary draft before closing the editor.

Run `runExample(browser, 'stable')` for an app that fetches new pages from the network while keeping one compatible offline reader. Run `runExample(browser, 'overwrite')` as a negative control. It must throw a saved-record error even though the count and ID stay the same. A pass on this example describes only the notebook.

## Connect a project

Use the [verifier](../scripts/update.mjs) with two real release builds in a disposable environment. Start on the older build. Keep the origin, public path, worker URL, manifest, identity and permissions consistent with production. Preserve real response headers and old hashed files for open windows. Playwright [request routing disables HTTP caching](https://playwright.dev/docs/api/class-browsercontext#browser-context-route). The verifier leaves caching enabled.

```js
import {verifyUpdate} from './plugin/skills/pwa-quality/scripts/update.mjs';
import {entry, adapter} from './local-release-fixture.mjs';

const result = await verifyUpdate(browser, entry, adapter);
```

Use an isolated HTTP loopback entry without credentials, a query or a fragment. The verifier follows the local manifest's original launch URL, including a public language parameter. Review the app, adapter and worker first. Block outside network access in the test environment. A browser proxy alone cannot isolate server-side code. Use synthetic data, no live services and a test queue whose delivery stays paused. Keep the runner serial and close your own servers in a `finally` block.

| Adapter field | What to supply |
|---|---|
| `from`, `to` | Distinct immutable release IDs. Render the running build from the loaded client code or read its bundle fingerprint independently of the server switch. |
| `seed(page)` | Save a real item and queue a change. Wait for the local transaction to finish. |
| `read(page)`, `offline(page)` | Wait for usable UI and return `{build, saved, pending}`. Both arrays need at least one record. Include unique string IDs and meaningful fields such as text, revision, owner or schedule. For the queue include the operation ID and payload. Records are compared in memory. The verifier reports counts and build labels. |
| `draft(page)`, `edit(page)`, `finish(page)` | Read the input text or an empty string, type a distinct unsaved edit, then explicitly discard only this test draft when asked. The original document, active worker, controller and draft must stay in place while the editor is open. |
| `publish(build)` | Switch the fixture to that build on the same origin. Keep existing data and registrations. Support switching back on failure. |
| `stopOrigin()`, `resumeOrigin()` | Make the origin unreachable, including existing worker connections. Restore the same address, server state and build. Returning an error page still counts as reachable. |
| `observe(page, build)` | Optional. Wait for the app's real discovery signal in the second window. With a waiting worker, use `waitForWorker(page, 'waiting')`. Leave this out for a stable worker. Never force an update to make discovery pass. |
| `offlineBuild(build)` | Optional. Expected offline reader ID for each build. By default it matches the online build. Supply a separate ID only for a deliberately independent, compatible reader. |
| `interrupt(build)` | Optional. Serve a broken worker release whose required asset cannot load. A normal second navigation must cause an installing worker to become redundant. The verifier restores the previous release and checks it offline before continuing. |
| `revise(page)` | Optional. Save another edit in the new version before rollback. Return the expected snapshot from the test plan independently of the observed state. |

The verifier throws on a mismatch or unavailable fixture. A missing interruption or new-build edit is reported as `not-tested`. It keeps one profile throughout, uses a marker in local storage and checks the content of an unrelated cache. It compares the [manifest identity](https://www.w3.org/TR/appmanifest/#id-member), launch URL, scope, display mode, worker registration and the build that really ran. A changed contract needs investigation. A missing fixture proves nothing about production.

For apps without a writable queue or with locked private content, run the applicable steps on a dedicated fixture and record the coverage separately. Never fabricate records, bypass a lock or expose private data to satisfy the example. For schema changes, test data written by both releases and several skipped versions. If rollback would lose a new field, stop and plan a compatible recovery build. In a separate [replay test](offline.md), release the queue, lose a reply and verify exactly one authorized server effect.

## Check the existing icon on each target device

1. Record the device, OS, browser, launch mode and old build. Install once with the [platform's actual flow](experience.md). Launch from the icon, save a synthetic item and capture its ID and content privately.
2. Publish the candidate to the isolated environment. Leave a draft in one window and open a second. Check that the draft survives. Interrupt the download and verify the old version still opens. Restore the candidate. A [waiting worker](https://web.dev/articles/service-worker-lifecycle) may need every old window to close.
3. Save or explicitly discard the draft. Use the app's update action if offered. Close all windows. Reopen **the original icon** online, offline and online again. Check the running build, saved item, queue and a useful action. Update discovery can take more than one launch. Record each launch and the wait. A changed icon image or title alone cannot prove the code changed.
4. Save an edit on the candidate, switch back to the compatible prior build and repeat. Keep existing data. Reinstalling, resetting storage, unregistering the worker or manually importing a backup invalidates the continuity test. Stop if a record is lost, overwritten, duplicated or appears under a different owner.

In the [release review](security.md), mark `sameIcon` only after the actual installed launch. A browser exercise cannot verify OS installation, server delivery or every supported version. Keep the exact target and the evidence for each finding.
