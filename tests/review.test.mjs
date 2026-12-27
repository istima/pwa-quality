import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {assess, scenario} from '../plugin/skills/pwa-quality/scripts/assess.mjs';
import {review} from '../plugin/skills/pwa-quality/scripts/review.mjs';
import {matchStatement} from '../plugin/skills/pwa-quality/scripts/assetlinks.mjs';

function sample(name) {
  return JSON.parse(readFileSync(new URL('../plugin/skills/pwa-quality/assets/'+name+'.json',import.meta.url)));
}
test('A browser install and an absent listing still require separate store decisions',()=>{
  const p=sample('example');
  const report=assess(p);
  assert.equal(report.distribution.browser.advice,'pilot');
  assert.equal(report.distribution.googlePlay.advice,'investigate');
  assert.equal(report.distribution.appStore.advice,'defer');
  assert.equal(report.distribution.appStore.basis,'policy-judgment');
  assert.match(report.distribution.appStore.reason,/4\.2/);
  assert.match(report.distribution.googlePlay.next,/signing/);
  assert.equal(report.distribution.microsoftStore.stage,'unknown');
  assert.equal(report.assessment.discovery.aso.status,'na');
  assert.equal(report.security,'separate-review-required');
  delete p.distribution;
  const legacy=assess(p);
  for(const entry of Object.values(legacy.distribution)){
    assert.equal(entry.stage,'unknown');
    assert.equal(entry.advice,'investigate');
    assert.ok(entry.next && entry.reason);
  }
});
test('A policy judgment or a test build cannot establish a live listing',()=>{
  const p=sample('example');
  const app=p.distribution.appStore;
  app.stage='live';
  assert.throws(()=>assess(p), /listing/);
  app.basis='operator';
  app.listing='https://apps.apple.com/us/app/demo/id123456';
  app.productId='123456';app.publisher='Example Co';
  assert.equal(assess(p).distribution.appStore.stage,'live');
  app.listing='https://example.org/';assert.throws(()=>assess(p), /listing/);
  delete p.distribution.appStore;
  p.distribution.apple={};assert.throws(()=>assess(p), /route/);
});
test('Search and AI reach overlap. Reconcile a transferred sale only once',()=>{
  assert.match(assess(sample('example')).measurementNote,/overlap/);
  const zero={gained:0,lost:0,cost:0};
  const sum=scenario({movedViews:0,extraViews:0,eligibleShare:0,webPageRPM:0,appPageRPM:0,
    otherMarginDelta:0,cost:0,channels:{aso:{gained:2*6,lost:10*(8-6)+8,cost:0},seo:zero,geo:zero}});
  assert.equal(sum.totalDelta,-16);
});
test('A partial security review is held even if the static checks passed',()=>{
  const s=sample('review');
  const result=review(s,s.build);
  assert.equal(result.decision,'hold');
  assert.equal(result.checks.length,9);
  assert.ok(result.missing.includes('identity'));
  delete s.checks.cache;
  const row=review(s,s.build).checks.find(r=>r.key==='cache');
  assert.equal(row.status,'not_run');
  assert.ok(row.owner && row.source);
  s.checks.cache={status:'fail',source:'test',evidence:'E-07',observation:'Other owner could read a draft'};
  assert.equal(review(s,s.build).decision,'stop');
  assert.deepEqual(review(s,s.build).failed,['cache']);
});
test('No release by omission, inapplicable core control, missing receipt or mismatched build',()=>{
  const s=sample('review');
  for(const row of Object.values(s.checks)) Object.assign(row,
    {status:'pass',source:'test',evidence:'local report 1',observation:'Synthetic control compared'});
  assert.equal(review(s,s.build).decision,'evidence-complete');
  assert.throws(()=>review(s,'different'),/build/);
  assert.throws(()=>review(s),/build/);
  s.checks.worker.status='na';assert.throws(()=>review(s,s.build),/worker/);
  s.checks.worker.status='pass';
  s.checks.worker.evidence=' ';assert.throws(()=>review(s,s.build),/evidence/);
  s.checks.worker.evidence='E-1';s.checks.push.status='na';
  assert.throws(()=>review(s,s.build),/inventory/);
  s.checks.push.source='inventory';
  assert.equal(review(s,s.build).decision,'evidence-complete');
  s.checks.typo={};assert.throws(()=>review(s,s.build),/typo/);
});
test('Android association must match the signing certificate, package and relation in one statement',()=>{
  const cert=Array(32).fill('AB').join(':');
  const name='org.example.reader';
  const link={relation:['delegate_permission/common.handle_all_urls'],
    target:{namespace:'android_app',package_name:name,sha256_cert_fingerprints:[cert]}};
  const other={...link,target:{...link.target,package_name:'org.example.other'}};
  assert.equal(matchStatement([other,link],name,cert).status,'match');
  const wrong={...link,target:{...link.target,sha256_cert_fingerprints:[cert.replace('AB','CC')]}};
  assert.equal(matchStatement([other,wrong],name,cert).status,'no-match');
  assert.equal(matchStatement([{...link,relation:[]}],name,cert).status,'no-match');
  assert.equal(matchStatement([{include:'https://example.org/links'}],name,cert).status,'inconclusive');
  assert.throws(()=>matchStatement([link],name,'AB'),/certificate/);
  assert.throws(()=>matchStatement({},name,cert),/array/);
});

test('A live Android or Windows listing needs the right host, product and publisher',()=>{
  for (const [key,productId,listing] of [
    ['googlePlay','org.example.sample','https://play.google.com/store/apps/details?id=org.example.sample'],
    ['microsoftStore','9TESTEXAMPLE','https://apps.microsoft.com/detail/9TESTEXAMPLE']
  ]) {
    const p=sample('example');
    const row=p.distribution[key];
    Object.assign(row,{stage:'live',advice:'maintain',basis:'operator',publisher:'Example',productId,listing});
    assert.equal(assess(p).distribution[key].listing,listing);
    row.productId+='X';
    assert.throws(()=>assess(p),/listing/);
    row.productId=productId;
    row.publisher='';
    assert.throws(()=>assess(p),/publisher/);
  }
});
test('Incomplete records identify the missing owner and reject invalid dates',()=>{
  const s=sample('review');
  s.checkedOn='2026-02-31';
  assert.throws(()=>review(s,s.build),/checkedOn/);
  s.checkedOn='2026-02-28';
  s.checks={};
  const result=review(s,s.build);
  assert.equal(result.missing.length,9);
  assert.ok(result.checks.every(row=>row.owner===s.reviewer));
  s.reviewer=' ';
  assert.throws(()=>review(s,s.build),/reviewer/);
});
