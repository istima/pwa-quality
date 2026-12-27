# Product decision and unit economics

## Compare the alternative and the discovery channels

Add all three fields from [the example](../assets/example.json) to each assessment, including commerce, subscription and privacy-first products.

* `idea` states why installing adds value over an ordinary URL and where a native alternative would matter.
* `capabilities` lists distinct jobs with `task`, boolean `critical`, `tab`, `installed`, `native` and `reason`. Use full, fallback, blocked, unknown or na. Record version, proof and the recovery cost. Inspect store wrappers separately. A critical blocked or inapplicable installed job fails. An unresolved or fallback critical job stays open until the promise is revised and the replacement tested. Relative loss/gain flags compare ordinal support only. A shared limitation can still block both routes. For actual lost completions use the exported `loss({opportunities,baselineRate,installedRate})` in scripts/assess.mjs with rates in [0,1]. Compare with the two baselines separately. See [worked example](capabilities.md).
* `discovery` has aso, seo and geo entries with `status` and `reason`. Use pass, fail, unknown, or na with scope evidence. Lack of console access is unknown. A search or listing regression fails. For legacy profiles missing this whole section, the assessment remains incomplete. A positive forecast alone cannot close a gate.

For publisher scenarios supply unique [per-channel amounts](economics.md). Use totalDelta for the decision, netDelta for the base only. A missing channel keeps the overall amount unknown. A measured negative scenario, unreviewed channels or missing gates prevent a new controlled trial. Existing products can still get targeted repairs. For other revenue models keep the traffic and functional analysis, evaluate signed changes in order or subscription contribution separately and do not manufacture an ad forecast.

## Evidence before scope

Describe the eligible group, completed action and repeated need. Check the product's actual return interval, repeat share, mobile and browser mix, conversion by acquisition source, network constraints, support cost, local-data dependency and owner constraints. Distinguish a measured event, a code path, an inference and a forecast. Compare feature cost with what a direct link already solves. A daily record, a saved project and a single purchase deserve different decisions.

In a profile, `returnNeed` is observed, plausible, weak or unknown. Cite the evidence and date. `state` is existing, new or unknown. `tracking` is opt-in, forbidden or unknown. `ads` is publisher, none-seen, forbidden or unknown. “None seen” requires a check of code, runtime, commercial documents and relevant markets. Include tag managers, server-rendered slots and direct sponsorships. Paid acquisition can affect attribution even when there are no publisher ads. Reconcile with the owner report if available.

Each gate has a reason and status pass, fail, unknown, or na where inapplicable. Name precisely which path was checked.

| Gate | Evidence to seek |
|---|---|
| identity | Same account, guest content, local archive, cookies, sign-out and external callback after relaunch |
| privacy | Sensitive cache, shared device, lock screen, revoke consent, removal, telemetry and backups |
| freshness | Prices, balances, edits, stock, version skew and failed connectivity |
| commerce | Orders, subscriptions, checkout return, ads, attribution, net contribution after refunds |
| rollback | Off switch for promotion, [original icon, drafts, saved records and queued writes survive upgrade and rollback](updates.md) |
| devices | Actual add, reopen, task, update and uninstall on primary devices |

A failure blocks expansion. Unknown state needs inspection. Weak or unknown demand defers promotion. Improve existing installations in place. An uncertain benefit, incomplete safety evidence or downside exposure keeps a new flow in an isolated prototype. A controlled trial is the highest recommendation. No score grants permission to ship. A prior policy can rule out an implementation even when all checks pass.

## Forecast when publisher inventory is present

Choose a fixed window and currency. For each market, browser and content cohort use comparable **page** denominators. Obtain M from web page views that would have occurred without the offer and are likely to move. Bound it by eligible existing views. Estimate adoption × share of visits displaced using weighted user groups, or estimate displacement directly from a holdout. Never multiply all traffic by install share blindly. New visits I could include offline views. Include the share q of (M + I) covered by the PWA page RPM. If that RPM already covers all PWA views, use q = 1. Measure with the same consent and eligibility rules. Do not count fill, consent loss, blocking, session depth or viewability twice.

```
displaced = M × webPageRPM / 1000
recovered = M × q × appPageRPM / 1000
newRevenue = I × q × appPageRPM / 1000
adDelta = recovered + newRevenue − displaced
netDelta = adDelta + otherMarginDelta − cost
```

`movedViews`, `extraViews`, `eligibleShare` use M, I and q. RPM includes realized yield. For an impression model start with ad opportunities × eligible share × fill × realized impression eCPM / 1000, using the platform's actual billable denominator. Never pass eCPM as page RPM. Include subscription and order contribution after fees, churn and refunds in otherMarginDelta. Include the same window's engineering amortization, delivery, support and maintenance in cost. Report gross exposure, recovery and net impact for downside, central and upside assumptions with sources. If demand is lost altogether, model forgone views separately as a loss. The calculator assumes homogeneous rates within each segment. Combine money across disjoint segments, never average their RPMs unweighted.

`breakEvenAdViews` and `breakEvenNetViews` are total extra views needed above M, rounded up. Null means a positive gap with zero effective yield. A null forecast means no model was supplied. The bundled fictional middle case loses $11.60 in ads and $19.60 after cost over 28 days. It takes 5,625 and 8,125 extra views respectively to break even. These figures are training inputs only.

See [Google page RPM](https://support.google.com/adsense/answer/112030), [Ad Manager metrics](https://support.google.com/admanager/answer/6334268), [GPT caching](https://developers.google.com/publisher-tag/guides/general-best-practices) and [placement policy](https://support.google.com/adsense/answer/1346295). Check actual network terms before deployment. Keep ad tags, requests, responses, attribution, auction, measurement and consent flows on the network. Never replay an ad offline. Keep install actions away from ad targets.

## Measure useful return

Use the project's opt-in event registry. If tracking is forbidden, use a voluntary observed task with synthetic content and no analytics, persistent identifiers or recordings. When consent is unclear do not introduce tracking. If consent is given, validate the action, receiver, deduplication and aggregate, then test refusal, withdrawal, replay and missing data. Exclude tests. Do not log content, URLs, precise location, credentials, medical events or ad identifiers.

Record eligibility and randomized assignment before exposure. Keep a single stable unit with no cross-context fingerprinting. If local assignment is lost on launch, use an authorized account-level join or a moderated study. Sample event contract with a fixed experiment, arm, release, placement, coarse platform and random event key only where permitted. Use a unique action ID for retries. Never double-count hydration or a visibility change.

| Observation | Meaning and denominator |
|---|---|
| eligible → assigned | Include all assigned units in the primary comparison, even those who ignore the offer |
| visible → click | Count only an actually visible offer once per placement and episode. CTR uses visible offers |
| help or native prompt → accepted, dismissed, failed | Branches differ. Acceptance uses known prompt outcomes. Keep unknowns separate |
| appinstalled signal | Platform event among supporting browsers, no universal installation count |
| standalone cold launch → useful action | Count at document start, separately track successful return to the saved task in a defined window |
| D1, D7, D30 return | Distinct assigned units with the core action on the specified calendar day, using only mature cohorts and an explicit timezone |

Compare ordinary access with the new offer after the **same** eligibility milestone. Keep user-requested help available in both. Estimate intention-to-treat difference in useful returns and total contribution per assigned unit across web and installed contexts. Predeclare baseline, minimum useful change, sample size, duration, analysis date, split, loss margin and stopping rule. For illustration, a 10% baseline and +2 percentage points, equal independent arms, two-sided 5% level and 80% power require roughly 3,840 per arm by normal approximation before attrition. Recalculate for the actual rate and design. At low volume start with task observations. Check assignment imbalance, mature windows, consent gaps, carryover, repeated testing and overlapping releases. Show counts, uncertainty and missing coverage. An absent outcome feed cannot establish failure or success. Compare eligible people, never installers against everyone else as causal evidence.

A positive roll-out case needs a useful lift and a predeclared acceptable lower bound for contribution, with no identity, safety, payment or consent breaches. Stop on those breaches immediately. Check support tickets, p75 loading and interaction, layout shifts, abandoned checkout, cancellations, ad yield and attribution. If inconclusive, keep the simpler flow. Revisit after the first complete outcome window.
