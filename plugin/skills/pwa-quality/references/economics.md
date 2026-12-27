# Adding ASO, SEO and GEO to the forecast

Use the [discovery audit](discovery.md) to identify changes in demand. Start with the [base forecast](decision.md) for the same market, currency, audience, counterfactual and time window. Add only incremental financial effects you can isolate. Label assumptions and evidence dates in the scenario's `basis`. Run the same reconciliation for downside, central and upside estimates.

## Reconcile money before entering it

1. Assign publisher ad effects to the base ad calculation. Enter shared delivery and maintenance expenses in base `cost`. Enter unrelated changes in order and subscription contribution in `otherMarginDelta`. Exclude any amounts that will appear in the channel rows.
2. Attribute each additional outcome to one channel. Record other influences separately. For example, a Google AI answer, web landing and installed return can all precede one sale. Keep the sale in exactly one bucket. If disjoint effects cannot be identified, leave the affected channels unknown. Aggregate amounts alone cannot prove independence.
3. For each channel supply three nonnegative finite amounts. `gained` is the additional contribution after variable expenses, `lost` is forgone contribution, and `cost` is additional channel expense. For demand that moves, enter only the difference in margin as a gain or loss. If a customer moves from a web order worth 8 in contribution to a store order worth 6, enter 2 under `lost`. A commission already included in the 6 has no separate charge. A changed source label alone has zero financial effect.

| Key | Possible gain | Possible loss | Separate incremental cost |
|---|---|---|---|
| `aso` | New retained store customers | Lower margin on transferred orders | Listing localization or release support |
| `seo` | Additional orders from eligible public pages | Orders lost after broken routing or a slower landing | Repair and monitoring specific to organic search |
| `geo` | Additional customers from cited answers | Forgone orders due to inaccurate or incomplete answers | Verifying and maintaining public answers |

Use contribution from completed outcomes. Do not convert raw impressions, citations, installation clicks or attribution gaps directly into revenue. A paid acquisition expense belongs in one cost bucket. Where there is no verified publisher inventory, follow the product's commercial evidence rules and keep the channel analysis separate from any ad forecast.

## Scenario example

This fictional scenario is in USD over 28 days. The three channel adjustments cover distinct customer groups outside the base commercial margin.

```json
{
  "basis": "Illustration only, disjoint store, search and assistant cohorts",
  "movedViews": 1000,
  "extraViews": 200,
  "eligibleShare": 0.5,
  "webPageRPM": 10,
  "appPageRPM": 10,
  "cost": 3,
  "otherMarginDelta": 1,
  "channels": {
    "aso": {"gained": 8, "lost": 4, "cost": 1},
    "seo": {"gained": 1, "lost": 2, "cost": 1},
    "geo": {"gained": 1, "lost": 0, "cost": 0.5}
  }
}
```

The base ad change is −4. Adding 1 in other margin and deducting 3 in cost gives `netDelta` of −6. Each `channelDelta` equals gained − lost − cost. The three changes are +3, −2 and +0.50. Thus `totalDelta` is −4.50.

At 0.005 per extra view, the combined forecast needs 1,100 extra views above the 1,000 moved views to break even. The plan already includes 200 extra views, leaving 900 more. The base-only `breakEvenNetViews` stays at 1,400. These thresholds assume fixed channel amounts as view count changes. Recalculate the scenario if the mix, costs or marginal yield changes.

## Missing data and limits

- Omit `channels` entirely for the original base-only result. Its `netDelta` always excludes the channel rows.
- With a `channels` object, a missing or null row yields a null entry in `channelDelta`. Known channels remain visible, while `totalDelta` and `breakEvenTotalViews` are null until all three rows are known. Use three zeros for a verified zero effect and document why.
- Unknown keys, incomplete rows, negative amounts and numeric strings are rejected. The caller must verify matching currency and duration. Store the units in the parent profile's `unit`.
- With complete channel evidence, `breakEvenTotalViews` is zero if the gap closes without new views. A positive gap with zero effective ad yield gives a null threshold even when `totalDelta` is known. Otherwise the threshold is rounded up to a whole number of views.

## Sales, subscriptions and products without confirmed publisher inventory

For a non-publisher you may provide `commerceScenarios` instead of `scenarios`, with a reviewed commerce gate and an explicit currency and time window in `unit`. Each row accepts only `basis`, `otherMarginDelta`, `cost` and `channels` as defined above. Deduct refunds, variable costs and displaced margin on existing customers. Keep attribution shifts separate. The output `commerceForecast` returns `totalExcludingAds` and leaves publisher revenue unestimated. A missing channel means the combined figure remains unknown. For products funded by ads and sales together, use the publisher scenario with otherMarginDelta once. If there is no financial objective, keep the model empty and document the safety and access trade-offs.
