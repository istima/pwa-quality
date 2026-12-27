import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {assess,loss} from '../plugin/skills/pwa-quality/scripts/assess.mjs';
function fixture(){
 const p=JSON.parse(readFileSync(new URL('../plugin/skills/pwa-quality/assets/example.json',import.meta.url)));
 p.returnNeed='observed';
 Object.values(p.gates).forEach(g=>g.status='pass');
 p.scenarios=p.scenarios.slice(-1);
 return p;
}
test('Tab and native comparisons stay independent',()=>{
 const p=fixture();const d=assess(p);
 assert.equal(d.assessment.comparisons.native[1].impact,'loss');
 assert.equal(d.assessment.comparisons.tab[1].impact,'same');
 assert.equal(d.assessment.comparisons.native[0].impact,'unknown');
 p.capabilities[1].critical=true;
 assert.equal(assess(p).decision,'fix-before-trial');
 p.capabilities[1].installed='fallback';
 assert.equal(assess(p).decision,'prototype-only');
 p.capabilities[1].critical='no';assert.throws(()=>assess(p));
});
test('Search and store regressions block an otherwise positive trial',()=>{
 for(const channel of ['aso','seo','geo']){
 const p=fixture();
 p.discovery[channel].status='fail';assert.deepEqual(assess(p).failed,[channel]);
 p.discovery[channel].status='unknown';assert.equal(assess(p).decision,'prototype-only');
 delete p.discovery[channel];assert.throws(()=>assess(p));
 }
 const p=fixture();
 p.scenarios[0].channels.seo.lost=100;
 assert.equal(assess(p).decision,'prototype-only');
 p.scenarios[0].channels.seo=null;
 assert(assess(p).unresolved.includes('channel-economics'));
});
test('Legacy data remains readable but cannot grant a trial with missing evidence',()=>{
 const p=fixture();delete p.idea; delete p.capabilities;delete p.discovery;
 assert.equal(assess(p).decision,'prototype-only');
});
test('Lost completions have an explicit denominator including the zero baseline',()=>{
 const rates={opportunities:200,baselineRate:0.9,installedRate:0.75};
 assert.deepEqual(loss(rates),{baseline:180,installed:150,lost:30,gained:0,relativeLoss:1/6});
 assert.equal(loss({...rates,baselineRate:0}).relativeLoss,null);
 for (const n of [-1,0.5,'100',null,Infinity])assert.throws(()=>loss({...rates,opportunities:n}));
 assert.throws(()=>loss({...rates,installedRate:1.1}));
});
test('Sales and subscriptions can model all channels without guessing ad yield',()=>{
 const p=fixture(), channels=p.scenarios[0].channels;
 p.commerceScenarios=[{basis:'fixture',channels,otherMarginDelta:11,cost:4}];
 assert.throws(()=>assess(p));
 delete p.scenarios;p.ads='none-seen';
 const r=assess(p);
 assert.equal(r.forecast,null);
 assert.equal(r.commerceForecast[0].totalExcludingAds,12);
 p.commerceScenarios[0].cost=50;
 assert.equal(assess(p).decision,'prototype-only');
 channels.seo=null;
 assert.equal(assess(p).commerceForecast[0].totalExcludingAds,null);
 assert.equal(assess(p).decision,'prototype-only');
 p.commerceScenarios[0].appPageRPM=1;assert.throws(()=>assess(p));
});
