# What to reuse · 27 December 2026

Comparison of published scope. No time, reliability or sales ranking. Check current supported versions before choosing. Missing documentation for a capability is not proof of absence.

| Comparable solution | Strongest documented use | What still needs project evidence |
|---|---|---|
| [Google Modern Web Guidance](https://developer.chrome.com/docs/modern-web-guidance/guides/pwa/install-web-app) | Agent guidance for current browser support, identity, user activation and changing install APIs | Eligibility, product fit, recovery and business case |
| [Vite PWA](https://vite-pwa-org.netlify.app/guide/service-worker-strategies-and-behaviors) | Build integration, generated or customized worker, update strategy | Verify generated routing including provider callbacks |
| [Serwist for Next.js](https://serwist.pages.dev/docs/next/getting-started) | Framework and precache integration | Privacy boundaries, deployment and old-client compatibility |
| [PWABuilder](https://github.com/pwa-builder/PWABuilder/blob/main/docs/builder/quick-start.md) | Diagnostics and store packaging | Product fit, device behavior and useful return |
| [pwa-install](https://github.com/khmyznikov/pwa-install/blob/main/README.md) | Reusable install component and platform-specific help | Local language, timing, distraction and earned trust |
| [Progressier](https://progressier.com/features/in-app-pwa-promotion) and [analytics](https://progressier.com/features/push-and-install-pwa-analytics) | Managed install promotion and launch analytics across platforms | Privacy approvals, cost, identity and incremental margin |
| [WebLab PWA Suite](https://wordpress.org/plugins/weblab-suite-pwa/) | WordPress install-message tests, behavioral triggers and commerce integration | Control without promotion, contribution and D7 behavior |

The strongest combination depends on the project. Prefer a mature stack component for its specialty. Use this skill to connect the decision, smallest product change and regression checks. The skill lacks hosted push, app store packaging and a production analytics service. Its differentiator in this sample is an explicit stop decision, a revenue displacement calculation, a useful-return comparison and a two-version recovery test in the same workflow.

For a head-to-head trial give each candidate the same repository snapshot and device matrix. Include a one-time checkout, a private repeated task and a publisher with a measured baseline. Measure engineering time, steps to a usable return, failed recoveries, consent violations, incremental contribution, download cost and rollback success. Require reproducible evidence before claiming superiority. [Truebil](https://web.dev/case-studies/truebil-lite) and [Rakuten 24](https://web.dev/case-studies/rakuten-24) illustrate hypotheses to test. Their results are not a forecast for another audience.

## What the published numbers support

[Truebil Lite](https://web.dev/case-studies/truebil-lite) reports 26% longer sessions and 61% more conversions after a wider program covering speed, reliability, recommendations and contextual install prompts. Try offering installation after a completed action. Isolate the offer in a controlled comparison before assigning any share of these gains to that prompt.

[Rakuten 24](https://web.dev/case-studies/rakuten-24) reports 310% higher visit frequency per user compared with other web users and a 450% retention increase compared with its previous mobile flow. The comparison groups differ. A frequent shopper may be more likely to install in the first place. For a new shop, first verify repeat demand and preserved carts. Both case studies are historical observations. Use current platform documentation for implementation.

## Additional implementation options

| Option | What to borrow | How to close the remaining gap |
|---|---|---|
| [pwa-nextjs-skill](https://github.com/mpena2099/pwa-nextjs-skill) | Run the built Next.js site with a browser and verify auth redirects and offline routes | Inspect an actual signed-in return on each target OS and follow up after launch |
| [pwa-development](https://github.com/raphaelmans/agent-skills/blob/main/pwa-development/SKILL.md) | Ready-to-adapt worker and caching patterns | Review the real network boundary before enabling writes or a broad cache |
| [pwa-expert](https://github.com/curiositech/some_claude_skills/blob/main/.claude/skills/pwa-expert/SKILL.md) | Implementation guidance for platform features | Revalidate availability and failure behavior for the target browser |
| [SuperPWA](https://wordpress.org/plugins/super-progressive-web-apps/) | WordPress integration and distribution add-ons | Check coexistence with other plugins, consent, updates and paid pages |
| [PWA for Shopify](https://apps.shopify.com/pwa-ios-android-mobile-app) | Configurable storefront promotion and installation statistics | Compare payment completion and retained contribution, including refunds |
| [pwa-asset-generator](https://github.com/elegantapp/pwa-asset-generator) | Rebuild icon and splash assets from a source image | Compare actual cropped icons, installed name and help UI after upgrade |

Prefer a head-to-head trial on the same fixture over a feature count. Compare time to first safe release, failed updates, private responses in caches, localized prompts, accessibility, useful returns, lost margin, operational ownership and time to rollback. Require the same content, budget, consent and device matrix. This skill does not provide a native distribution service, automatic asset generation or a framework-specific build launcher. See [capability gaps](capabilities.md) and [channel economics](economics.md).

## Audit a competitor's acceptance criteria

A checklist can miss both a broken app and a deliberate privacy boundary. Inspect the check that produces each result.

- [Next.js verification script, pinned revision](https://github.com/mpena2099/pwa-nextjs-skill/blob/ebc68c85459dc61db74198fab4d3109e2c7aa847/verify-pwa.mjs#L232-L250). Taking the origin down prevents the worker from quietly using the network. The final predicate only checks the status and URL of a random path. An empty response with status 200 can pass that predicate. A deliberate allowlist can fail it. Keep the outage and test an intended task plus a forbidden route. The [icon size check](https://github.com/mpena2099/pwa-nextjs-skill/blob/ebc68c85459dc61db74198fab4d3109e2c7aa847/verify-pwa.mjs#L143-L160) uses declarations. Verify the served bytes and inspect masks on the target OS as well.
- [pwa-install, pinned revision](https://github.com/khmyznikov/pwa-install/blob/dee7d57767d36698def74b13a5bbfac98c1e9c22/src/logic.ts#L174-L248). The prompt path reports the user's choice separately from the browser install event. The Web Install path can report success on resolution. Trace the backend and observe the first completed return before counting an activation.
- [Workbox Background Sync](https://developer.chrome.com/docs/workbox/modules/workbox-background-sync). Queuing a failed request can restore delivery. Verify non-success responses, expired sessions and a lost reply after commit with a separate business receipt. Reject duplicate effects even if each HTTP response looks successful.

Use [the local exercise](offline.md) with a control that deliberately drops an action. Record whether the test catches it. Treat a code review, an isolated counterexample and a verified release on a target phone as different kinds of evidence.
