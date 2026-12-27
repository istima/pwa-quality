import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {assess, scenario} from '../plugin/skills/pwa-quality/scripts/assess.mjs';
import {review} from '../plugin/skills/pwa-quality/scripts/review.mjs';
import {matchStatement} from '../plugin/skills/pwa-quality/scripts/assetlinks.mjs';

function sample(name) {
  return JSON.parse(readFileSync(new URL('../plugin/skills/pwa-quality/assets/'+name+'.json',import.meta.url)));
}
const context = {
  market:'US', locale:'en-US', release:'1.0.4', checkedOn:'2025-01-31', evidence:'Release console #17'
};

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
  Object.assign(app,context);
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
const updateFields=['sameIcon','saved','pending','draft','offline','interruption','rollback'];
function completeReview() {
  const s=sample('review');
  for(const row of Object.values(s.checks)) Object.assign(row,
    {status:'pass',source:'test',evidence:'local report 1',observation:'Synthetic control compared'});
  for(const field of updateFields) s.checks.rollback.update[field]='pass';
  return s;
}
test('No release by omission, inapplicable core control, missing receipt or mismatched build',()=>{
  const s=completeReview();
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

test('Source inspection alone cannot establish launch from the original icon',()=>{
  const s=completeReview();
  s.checks.rollback.source='inspection';
  assert.throws(()=>review(s,s.build),/original icon/);
  s.checks.rollback.source='operator';
  assert.equal(review(s,s.build).decision,'evidence-complete');
});

test('A legacy pass or incomplete update holds the rollback check and lists every gap',()=>{
  const s=completeReview();
  delete s.checks.rollback.update;
  const legacy=review(s,s.build);
  assert.equal(legacy.decision,'hold');
  assert.deepEqual(legacy.missing,['rollback']);
  assert.equal(legacy.checks.at(-1).status,'not_run');
  assert.deepEqual(legacy.checks.at(-1).update.missing,['from','to',...updateFields]);
  for(const key of ['from','to',...updateFields]) {
    const record=completeReview();
    delete record.checks.rollback.update[key];
    const result=review(record,record.build);
    assert.equal(result.decision,'hold');
    assert.deepEqual(result.checks.at(-1).update.missing,[key]);
  }
  const fresh=sample('review');
  assert.deepEqual(review(fresh,fresh.build).checks.at(-1).update.missing,updateFields);
});
test('Update failures override a claimed pass, an unchecked parent and other malformed fields',()=>{
  for(const key of updateFields) {
    const s=completeReview();
    s.checks.rollback.update[key]='fail';
    const result=review(s,s.build);
    assert.equal(result.decision,'stop');
    assert.deepEqual(result.failed,['rollback']);
    assert.equal(result.checks.at(-1).status,'fail');
    assert.deepEqual(result.checks.at(-1).update.failed,[key]);
  }
  const s=sample('review');
  Object.assign(s.checks.rollback.update,{saved:'fail',draft:'fail',to:'wrong-target'});
  s.checks.cache.observation='ok';
  const result=review(s,s.build);
  assert.equal(result.decision,'stop');
  assert.deepEqual(result.checks.at(-1).update.failed,['saved','draft']);
  assert.ok(!result.checks.at(-1).update.missing.includes('saved'));
  assert.ok(result.errors.some(message=>message.includes('update.to')));
});
test('Update evidence requires two distinct builds, exact target and recognized fields',()=>{
  for(const patch of [{from:'reader-demo-42'},{from:' reader-demo-42 '},{from:' '},{from:42},
    {to:'reader-demo-43'},{to:' reader-demo-42'},{to:''},{typo:'pass'},{saved:'passed'}]){
    const s=completeReview();
    Object.assign(s.checks.rollback.update,patch);
    assert.throws(()=>review(s,s.build),/update/);
  }
  for(const patch of [null,[],false,'pass']) {
    const s=completeReview();
    s.checks.rollback.update=patch;
    assert.throws(()=>review(s,s.build),/update/);
  }
  const s=completeReview();
  s.checks.rollback.updates={sameIcon:'fail'};
  assert.throws(()=>review(s,s.build),/rollback.updates/);
});
test('Only absent features with a documented exemption can be waived on update',()=>{
  for(const key of updateFields) {
    const s=completeReview();
    const u=s.checks.rollback.update;
    u[key]='na';
    assert.throws(()=>review(s,s.build),/update/);
    u.exemptions={[key]:'ok'};
    assert.throws(()=>review(s,s.build),/update/);
    u.exemptions[key]='Feature absent in both releases per inventory R-35';
    if(['sameIcon','interruption','rollback'].includes(key)) {
      assert.throws(()=>review(s,s.build),/update/);
    } else {
      const result=review(s,s.build);
      assert.equal(result.decision,'evidence-complete');
      assert.deepEqual(result.checks.at(-1).update.exemptions,u.exemptions);
    }
  }
  for(const exemptions of [{pending:'Stale reason'},{typo:'Old record'},[],null]){
    const s=completeReview();
    s.checks.rollback.update.exemptions=exemptions;
    assert.throws(()=>review(s,s.build),/update/);
  }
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
    Object.assign(row,{...context,stage:'live',advice:'maintain',basis:'operator',publisher:'Example',productId,listing});
    assert.equal(assess(p).distribution[key].listing,listing);
    row.productId+='X';
    assert.throws(()=>assess(p),/listing/);
    row.productId=productId;
    row.publisher='';
    assert.throws(()=>assess(p),/publisher/);
  }
});

test('A pilot needs both a known stage and a basis',()=>{
  for (const field of ['stage','basis']) {
    const p=sample('example');
    Object.assign(p.distribution.googlePlay,{advice:'pilot',[field]:'unknown'});
    assert.throws(()=>assess(p),/pilot/);
  }
});

test('Live status is scoped to a dated market, locale, release and evidence reference',()=>{
  const p=sample('example');
  const app=p.distribution.appStore;
  Object.assign(app,context,{stage:'live',basis:'operator',advice:'maintain',publisher:'Reader Co',
    listing:'https://apps.apple.com/us/app/demo/id123456',productId:'123456'});
  assert.deepEqual(assess(p).distribution.appStore,app);
  for(const field of Object.keys(context)) {
    delete app[field];
    assert.throws(()=>assess(p),new RegExp(field));
    app[field]=context[field];
  }
  for(const [field,value] of [['checkedOn','2999-01-01'],['checkedOn','2025-02-29'],
    ['market','GB'],['evidence','OK'],['locale','unknown']]){
    app[field]=value;
    assert.throws(()=>assess(p));
    app[field]=context[field];
  }
});

test('A service path segment, stray ID or duplicate ID parameter is not a listing',()=>{
  for (const [route,productId,listing] of [
    ['appStore','letters','https://apps.apple.com/us/app/demo/idletters'],
    ['appStore','123','https://apps.apple.com/us/app/id123/extra'],
    ['microsoftStore','detail','https://apps.microsoft.com/detail/9OTHERID1234'],
    ['microsoftStore','9TESTEXAMPLE','https://apps.microsoft.com/search/9TESTEXAMPLE'],
    ['googlePlay','org.example.demo','https://play.google.com/store/apps/details?id=org.example.demo&id=org.other']
  ]) {
    const p=sample('example');
    Object.assign(p.distribution[route],context,{stage:'live',advice:'maintain',
      basis:'operator',publisher:'Reader Co',productId,listing});
    assert.throws(()=>assess(p),/listing/);
  }
});

test('No future dates, generic pass statements, wrong targets or expired evidence',()=>{
  const s=sample('review');
  s.checkedOn='2999-02-01';
  assert.throws(()=>review(s,s.build),/checkedOn/);
  s.checkedOn='2025-01-31';
  for (const field of ['evidence','observation']) {
    const prev=s.checks.cache[field];
    s.checks.cache[field]=' ok. ';
    assert.throws(()=>review(s,s.build),new RegExp(field));
    s.checks.cache[field]=prev;
  }
  assert.throws(()=>review(s,s.build,{target:'other'}),/target/);
  assert.throws(()=>review(s,s.build,{since:'2025-02-01'}),/stale/);
  assert.equal(review(s,s.build,{target:s.target,since:s.checkedOn}).decision,'hold');
});

test('A reported failure on the expected build wins over missing or invalid receipts',()=>{
  const s=sample('review');
  s.checks.cache={status:'fail',source:'test',observation:'Private history visible'};
  s.checks.rollback={status:'fail'};
  s.checks.origin={status:'pass',observation:'ok'};
  const result=review(s,s.build);
  assert.equal(result.decision,'stop');
  assert.deepEqual(result.failed,['cache','rollback']);
  assert.ok(result.errors.some(message=>message.includes('cache.evidence')));
  assert.throws(()=>review(s,'wrong'),/build/);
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
