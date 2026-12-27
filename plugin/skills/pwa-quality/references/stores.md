# Can this PWA reach an app store?

Answer for **each product and market**, including products with no listing. Installing from the browser creates no store listing. A store requires its own package, publisher account, review and release. [Adding a web app on iPhone](https://support.apple.com/guide/iphone/open-as-web-app-iphea86e5236/27/ios/27) remains a useful route even if App Store review looks unlikely.

Return one row per route. Replace each question with evidence or an explicit unknown.

| Route | Who benefits beyond web install? | Current state and proof | Decision, blocker and next test |
|---|---|---|---|
| Browser | Which repeat task? | Which device completed it? | Keep, improve or defer the offer? |
| Google Play | Which Android audience? | Signed build and verified origin? | Test a package or stay on web? |
| Apple App Store | What makes the iOS experience worth installing? | What can a reviewer complete beyond the website? | Build a prototype or defer? |
| Microsoft Store | Is there Windows demand? | Which publisher and package? | Test distribution or skip? |

Record the date, storefront, locale and release. Check current rules for that account and country. Distinguish a candidate, a tested build, a submission, approval and a live listing. Verify a live claim against the publisher, product ID and accessible listing in that market. A missing link on the website leaves status unknown. Obtain explicit authorization before registering, signing, accepting terms, submitting or releasing.

## Google Play

1. For an owned HTTPS app, consider an Android package using a [Trusted Web Activity](https://developer.chrome.com/docs/android/trusted-web-activity/quick-start). Check [mobile utility and reliability](https://support.google.com/googleplay/android-developer/answer/9898783?hl=en), [target API](https://support.google.com/googleplay/android-developer/answer/11926878?hl=en), package ID and [signed Android App Bundle](https://support.google.com/googleplay/android-developer/answer/9859152?hl=en). Keep signing secrets outside the report.
2. Verify [Digital Asset Links](https://developer.android.com/training/app-links/configure-assetlinks) on every trusted origin. Check `https://<host>/.well-known/assetlinks.json` directly over HTTPS, without redirects, as JSON. Match the package name, link handling relation and SHA-256 fingerprint of the certificate that signs the installed app. With Play App Signing use the Play app signing certificate. The upload key can differ. Test a Play-delivered build. A Custom Tab appearing instead of the trusted view can indicate failed verification.
3. Check [closed testing requirements](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en). For personal accounts created after November 13, 2023, confirm at least 12 testers continuously opted in for 14 days before applying for production access. Recheck at submission.
4. Reconcile the privacy policy, [Data safety](https://support.google.com/googleplay/android-developer/answer/10787469?hl=en), third-party data flows and [health declaration](https://support.google.com/googleplay/android-developer/answer/14738291?hl=en), including a declaration of no health features when applicable. For in-app account creation, verify [deletion requests in the app and on the web](https://support.google.com/googleplay/android-developer/answer/13327111?hl=en).
5. Follow [Play payments rules](https://support.google.com/googleplay/android-developer/answer/9858738?hl=en) through every web checkout and sign-up link. Default to Play Billing for in-app digital purchases unless a documented exception or applicable regional program covers this flow. Verify enrollment. Keep physical goods and services outside Play Billing.

## Apple App Store

1. Assess a separately signed iOS app under [App Review Guidelines §4.2](https://developer.apple.com/app-store/review/guidelines/#minimum-functionality). A thin website wrapper risks rejection. Name a useful complete workflow, demonstrate what the app adds over the website and show it in the build. For example, a learner could save selected text from another app through a share extension and practice it offline. One feature never guarantees approval. Defer if the only benefit is a different install button.
2. Check [§§3.1.1–3.1.3](https://developer.apple.com/app-store/review/guidelines/#payments) separately for selling digital access, using an existing subscription and linking to another checkout. Plan In-App Purchase for digital unlocks unless an exception applies. Verify storefront-specific link rules and entitlements. US link rules do not apply worldwide. Use other payment methods for physical goods consumed outside the app.
3. Verify [app privacy disclosures](https://developer.apple.com/app-store/app-privacy-details/) including SDKs, the privacy policy, login alternatives where required (§4.8), and in-app deletion for accounts created in the app (§5.1.1). For a health diary check claims, data handling and advertising restrictions under [§§1.4 and 5.1.3](https://developer.apple.com/app-store/review/guidelines/). Keep real records out of previews and review accounts.
4. Verify the bundle ID, current build requirements, [App Store Connect build](https://developer.apple.com/help/app-store-connect/manage-builds/upload-builds/), supported devices, age rating, screenshots and reviewer access. Provide a synthetic demo account or full demo mode where needed, a working backend and review notes describing the added workflow.

## Microsoft Store

For a Windows audience follow [Microsoft's PWA submission guide](https://learn.microsoft.com/en-us/microsoft-edge/progressive-web-apps/how-to/microsoft-store). Match the Partner Center reservation and publisher identity to the generated Windows package. Check desktop input, resizing, deep links and updates before certification.

## Decide whether to ship

Test the distributed build on a target device. Exercise new and existing users, [guest transfer and offline recovery](offline.md), authentication callbacks, external domains, sandbox purchase, restore, refund and sign-out as applicable. Stop for data exposure, lost work, duplicate charges or unresolved policy conflicts. Recheck after web deployments even if the package stays unchanged.

Use [ASO](discovery.md) for each store listing. Keep public canonical pages and direct content links usable for SEO. For GEO publish verifiable installation options and limitations on those pages. Neither indexing nor citation is guaranteed. Count a subscriber who moves from web to store once. Compare [incremental contribution](economics.md) after displaced ads, fees, support, development and ongoing review costs. If demand is unknown, specify a measurable pilot before recommending a store investment.

## Record the decision

Add `distribution` to the [product profile](../assets/example.json). Run `node scripts/assess.mjs profile.json`. Each route has an independent stage and recommendation. When evidence is missing, the script returns a question for that route. An ASO performance score can remain unavailable while distribution is still worth exploring.

- Use `browser`, `googlePlay`, `appStore` and `microsoftStore`. Record `stage` as `unknown`, `candidate`, `tested`, then `available` for the browser or `submitted`, `approved`, `live` for stores.
- Set `advice` to `investigate`, `pilot`, `defer` or `maintain`. A pilot is a proposed experiment and needs both a known stage and a stated basis. Check the separate product decision and security review before running it.
- Record `basis` as `unknown`, `estimate`, `policy-judgment`, `test` or `operator`. In `reason` include the dated observation, audience, added value, evidence reference and blocker. Set `next` to the smallest test that would change the recommendation. Separate reviewer judgment from owner or console evidence. Never predict acceptance from a passing technical check.
- Record the two-letter country code in `market`, the listing language in `locale`, the build or version in `release`, a UTC date in `checkedOn` (YYYY-MM-DD) and a redacted reference in `evidence`. These fields are required for `live` and preserved on other routes when supplied. Use a separate profile per storefront. A verified US listing says nothing about availability in Canada.
- For `live`, also supply `basis: "operator"`, `publisher`, `productId` as a string and a canonical HTTPS `listing`. The offline check accepts Google Play's `/store/apps/details?id=<package>`, Apple's `/<country>/app/<name>/id<number>` (country and name optional) and Microsoft's `/detail/<store-id>` with its [12-character product ID](https://learn.microsoft.com/en-us/windows/uwp/monetize/in-app-purchases-and-trials#store-ids). The store host must match the route. An explicit Apple country or Google/Microsoft `gl` must agree with the market. For other URL formats obtain a canonical product link.
- Confirm the actual page, language, release, country and publisher independently. The script validates the record and URL structure locally. Use `unknown` when you cannot verify the listing.

### Check a saved Android statement

Save the authorized origin's public response body locally. Set `PLAY_CERT_SHA256` to the **public** colon-separated fingerprint from the app signing certificate in Play Console. Supply only this fingerprint. No keystore or key material is needed.

```sh
node scripts/assetlinks.mjs assetlinks.json org.example.reader "$PLAY_CERT_SHA256"
```

An exact match requires the link relation, Android namespace, application ID and certificate in the same statement. Exit 0 means a matching entry in this file, 1 no match, 2 invalid input, 3 unresolved includes. The script never follows includes. Check every origin, delivery headers, redirects, certificate rotation and on-device verification separately. Keep the file and the evidence outside the plugin.
