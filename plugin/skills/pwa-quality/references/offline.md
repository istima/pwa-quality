# A saved task across restarts

Choose one task with an observable result. Write down the owner, stable record ID, relevant content, expected change and source of truth. Decide which parts may be read before the next identity check. If a device is shared, prefer a locked screen and public help over a cached private view.

## Specify the promise

| Transition | Evidence to collect | Stop release if |
|---|---|---|
| First visit before the worker activates | Status of the download, actual cache contents and the point the UI promises readiness | Readiness appears before the required files and data exist |
| Connection drops while editing | Text in the form, explicit save result and pending count | The app claims an unsaved draft was saved or silently reloads |
| Close all pages and reopen twice without a server | First useful action, durable change, route and recovery message | An empty shell or the wrong person’s content appears |
| Guest opens a separate storage context | Original count, preview, additions, conflicts, second import and source after reload | Existing edits disappear, scheduling changes, or importing twice adds records |
| Server commits and the reply disappears | One authorized effect in durable state after retries | The queue clears on an ambiguous reply or a duplicate action is applied |
| Sign out or switch owner before reconnect | Per-owner pending state and a check for private data in caches, logs, history and exports | One owner can read or send another owner’s data |

## Implement the smallest useful path

1. Cache a versioned set of public assets. Keep private API responses, login, payments and personalized HTML out of shared caches. Allow only known navigation routes. Serve the prior version until the update is complete. Avoid forcing a refresh during editing.
2. Save business state and its pending operation in one durable transaction. Show a local save only after commit. Handle quota, denied storage, a blocked upgrade and eviction. Local data can disappear. Offer a recovery path before someone clears it.
3. Tie each operation to one authenticated owner and an immutable ID. The server must verify the owner, reject a changed payload for the same ID and commit the receipt with the effect. On timeout reuse the same ID. On conflict reconcile against fresh state. On expiry stop and verify the owner again. Retry on foreground entry and explicit user action even if background work is unavailable.
4. For guest data, test two fresh profiles even on the same origin. [WebKit explains which cookies may transfer](https://webkit.org/blog/14787/webkit-features-in-safari-17-2/). Offer the handoff before installation and recovery inside the new window. Prefer verified account sync for sensitive data. If a file is appropriate, disclose readable contents, require an explicit action and export only the necessary fields. Exclude tokens, drafts, account metadata and private logs. Limit bytes before parsing, validate version, relationships, IDs and field lengths. Preview counts and conflicts. Recheck current state inside the write transaction. Preserve local edits, allow cancel, keep the source intact and explain when the user may delete the copy.
5. Measure completion per eligible person. Separate launch, recovery offered, recovery confirmed, first successful task and repeat use. Record no card text or private content. Include lost work, blocked access and displaced revenue in the [decision](decision.md).

## Run the contracts

For changes between versions, [run the update exercise](updates.md) on the same profile before testing a separate installation or export.

[The helpers](../scripts/journey.mjs) accept an existing Playwright Chromium browser and application callbacks. Use a local HTTP fixture with synthetic data and no external connections. The route filter alone cannot isolate every worker request. The [worked exercise](../assets/journey-example.mjs) ships with the skill. Review the local files first. Run the following from the skill directory in a test project with Playwright installed. Reuse the existing browser if your test process already owns one.

```js
import { chromium } from 'playwright'
import exercise from './assets/journey-example.mjs'
const browser = await chromium.launch()
try {
  await exercise(browser)
} finally {
  await browser.close()
}
```

- `verifyOfflineTask(browser, url, adapter)` uses `seed`, `stopOrigin`, `read`, `act`, `resumeOrigin`, `reconnect` and the values `initial` and `expected`. Stop the real fixture server while retaining its database. Read through the UI before and after the action, after the second launch and after reconnect.
- `verifyTransfer(browser, url, adapter)` uses `seed`, `read`, `download`, `restore` and optional `seedTarget`. Read sorted rows from the destination with durable IDs, meaning, locale and schedule. Include at least one new item and one local conflict. Test malformed and oversized files separately.
- `verifyReplay({submit, inspect, expected})` starts with an empty fixture ledger. Commit once and drop the first response. Read the authoritative business result and receipt after every attempt. A client counter alone proves little.

Repeat on each target OS, including a real installation, low storage, an interrupted update, account switching, a delayed connection and rollback. Label every unchecked case explicitly.
