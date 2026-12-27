import {test} from 'node:test';
import assert from 'node:assert/strict';
import {scenario} from '../plugin/skills/pwa-quality/scripts/assess.mjs';

const base = {
  movedViews: 1000, extraViews: 200, eligibleShare: 0.5, webPageRPM: 10, appPageRPM: 10,
  cost: 3, otherMarginDelta: 1
};
const zero = {gained: 0, lost: 0, cost: 0};
const unchanged = {aso: zero, seo: zero, geo: zero};
const modeled = {
  aso: {gained: 8, lost: 4, cost: 1},
  seo: {gained: 1, lost: 2, cost: 1},
  geo: {gained: 1, lost: 0, cost: 0.5}
};

test('Omitting channels preserves every original field without adding any', () => {
  assert.deepStrictEqual(scenario(base), {
    displaced: 10, recovered: 5, newRevenue: 1, adDelta: -4, netDelta: -6,
    breakEvenAdViews: 1000, breakEvenNetViews: 1400
  });
});

test('Independent channel cash flows adjust the combined result exactly once', () => {
  const result = scenario({...base, channels: modeled});
  assert.deepStrictEqual(result, {
    ...scenario(base), channelDelta: {aso: 3, seo: -2, geo: 0.5},
    totalDelta: -4.5, breakEvenTotalViews: 1100
  });
  const atTarget = scenario({...base, channels: modeled, extraViews: result.breakEvenTotalViews});
  assert.equal(atTarget.totalDelta, 0);
  assert.equal(atTarget.breakEvenTotalViews, 1100);
  assert.ok(scenario({...base, channels: modeled, extraViews: 1099}).totalDelta < 0);
});

test('Unknown, missing and measured zero effects remain distinct', () => {
  for (const channels of [{aso: modeled.aso}, {aso: modeled.aso, seo: null, geo: null}]) {
    assert.deepStrictEqual(scenario({...base, channels}), {
      ...scenario(base), channelDelta: {aso: 3, seo: null, geo: null},
      totalDelta: null, breakEvenTotalViews: null
    });
  }
  assert.deepStrictEqual(scenario({...base, channels: {}}).channelDelta, {aso: null, seo: null, geo: null});
  assert.deepStrictEqual(scenario({...base, channels: unchanged}), {
    ...scenario(base), channelDelta: {aso: 0, seo: 0, geo: 0},
    totalDelta: -6, breakEvenTotalViews: 1400
  });
});

test('Non-ad gains can close a gap even with no eligible ad views', () => {
  const offline = {...base, eligibleShare: 0};
  assert.equal(scenario({...offline, channels: unchanged}).breakEvenTotalViews, null);
  for (const gained of [12, 13]) {
    const result = scenario({...offline, channels: {...unchanged, geo: {...zero, gained}}});
    assert.equal(result.breakEvenTotalViews, 0);
    assert.equal(result.totalDelta, gained - 12);
  }
});

test('Rounding tolerates floating noise and rounds a fractional view upwards', () => {
  const channels = {...unchanged, seo: {gained: 0.3, lost: 0.2, cost: 0.1}};
  assert.equal(scenario({...base, channels}).channelDelta.seo, 0);
  channels.aso = {...zero, cost: 0.001};
  assert.equal(scenario({...base, channels}).breakEvenTotalViews, 1401);
});

test('Reject malformed channel keys, incomplete rows and invalid money even after a null', () => {
  for (const channels of [null, undefined, false, 'seo', [], 2, new Date(), {search: zero},
    {geo: []}, {aso: undefined}, {seo: '3'}, {geo: {...zero, currency: 'GBP'}}]) {
    assert.throws(() => scenario({...base, channels}), /channels/);
  }
  for (const field of Object.keys(zero)) {
    const missing = {...zero};
    delete missing[field];
    for (const row of [missing, ...[-1, '1', NaN, Infinity, -Infinity, false, null, undefined]
      .map(value => ({...zero, [field]: value}))]) {
      assert.throws(() => scenario({...base, channels: {aso: null, geo: row}}),
        error => error.message.includes('channels.geo.' + field));
    }
  }
});

test('Guard against channel, total and required-view overflow', () => {
  const huge = Number.MAX_VALUE;
  const gain = {...zero, gained: huge};
  assert.throws(() => scenario({...base, channels: {aso: {...zero, lost: huge, cost: huge}}}), /channels.aso/);
  assert.throws(() => scenario({...base, channels: {...unchanged, aso: gain, seo: gain}}), /totalDelta/);
  assert.throws(() => scenario({...base, channels: {...unchanged, geo: {...zero, lost: huge}}}), /View count/);
});
