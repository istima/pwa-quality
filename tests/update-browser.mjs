import assert from 'node:assert/strict';
import {runExample} from '../plugin/skills/pwa-quality/assets/update-example.mjs';

// Run serially on the caller's browser. A rejection must name the intended
// failure so a setup error or missing worker cannot pass a negative control.
export default async function exercise(browser) {
  for (const scenario of ['normal','stable']) {
    const report = await runExample(browser, scenario);
    assert.equal(report.passed, true);
    assert.deepEqual(report.transitions.map(t=>[t.from,t.to]), [['v1','v2'],['v2','v1']]);
    assert.equal(report.interruptedUpdate,scenario==='normal'?'recovered':'not-tested');
    assert.equal(report.newBuildEdit,'retained');
    assert.equal(report.osInstall,'not-tested');
    assert.ok(report.transitions.every(t=>t.saved === 1 && t.pending === 1 && t.draftPreserved && t.offline && t.reopenedOnline));
    assert.doesNotMatch(JSON.stringify(report), /Catch the morning train|Buy a return ticket|Take the evening train/);
    console.log('PASS update and rollback', scenario);
  }
  for (const [scenario, reason] of [
    ['stale', /running build/i],
    ['overwrite', /saved records/i],
    ['drop-pending', /pending records/i],
    ['draft-loss', /draft|editing document/i],
    ['stale-offline', /offline build/i],
    ['reconnect-loss', /saved records/i],
    ['rollback-loss', /saved records/i],
    ['identity', /manifest identity/i],
    ['reset-profile', /profile reset/i],
    ['takeover', /took over/i],
  ]) {
    await assert.rejects(runExample(browser, scenario), reason, scenario);
    console.log('PASS rejected', scenario);
  }
}
