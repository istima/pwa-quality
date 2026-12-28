import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {scenario,assess} from '../plugin/skills/pwa-quality/scripts/assess.mjs';
import {createInstallController} from '../plugin/skills/pwa-quality/assets/install.mjs';
const input=()=>JSON.parse(readFileSync(new URL('../plugin/skills/pwa-quality/assets/example.json',import.meta.url)));
test('Does not count all installs as lost visits',()=>{
  let s=input().scenarios[1];
  const r=scenario(s);
  assert.equal(r.breakEvenAdViews,5625); assert.equal(r.breakEvenNetViews,8125);
  assert(Math.abs(r.adDelta+11.6)<1e-9);
  assert.equal(scenario({...s,movedViews:0}).displaced,0);
  assert.equal(scenario({...s,eligibleShare:0}).breakEvenAdViews,null);
  assert.equal(scenario({...s,eligibleShare:0,otherMarginDelta:58}).breakEvenNetViews,0);
  assert.equal(scenario({...s,webPageRPM:0,appPageRPM:0}).breakEvenAdViews,0);
});
test('Unknown or impossible data cannot silently produce a forecast',()=>{
  for (const field of ['extraViews','cost','eligibleShare','otherMarginDelta','appPageRPM','webPageRPM','movedViews'])
    for (const v of [null,NaN,undefined,'1',Infinity]) assert.throws(()=>scenario({...input().scenarios[1],[field]:v}));
  for(const v of [-0.1,1.01]) assert.throws(()=>scenario({...input().scenarios[0],eligibleShare:v}));
  assert.throws(()=>assess({...input(),ads:'none-seen'}));
  assert.throws(()=>assess({...input(),gates:{}}));
});
test('Existing apps, weak cases and critical failures require different interventions',()=>{
  const p=input();
  assert.equal(assess(p).decision,'prototype-only');
  p.state='existing';
  assert.equal(assess(p).decision,'improve-existing');
  p.returnNeed='weak';
  assert.equal(assess(p).decision,'defer-promotion');
  p.gates.identity.status='fail';
  assert.equal(assess(p).decision,'fix-before-trial');
  p.tracking='forbidden'; delete p.scenarios;
  assert.equal(assess(p).measurement,'moderated-no-tracking');
  assert.equal(assess(p).forecast,null);
  assert(assess(p).unresolved.includes('ads'));
});
test('Only a supported use case with no open gates can reach a trial',()=>{
  const p=input(); p.returnNeed='observed';
  for(const gate of Object.values(p.gates)) gate.status='pass';
  assert.equal(assess(p).decision,'prototype-only');
  p.scenarios=p.scenarios.slice(-1);
  assert.equal(assess(p).decision,'controlled-trial');
  p.gates.devices.status='unknown';
  assert.equal(assess(p).decision,'prototype-only');
});
function setup(secure=true, standalone=false){
  const media=Object.assign(new EventTarget(),{matches:false});
  const w=Object.assign(new EventTarget(),{isSecureContext:secure,matchMedia:()=>media,navigator:{standalone}});
  const control=createInstallController(w);
  const offer=prompt=>w.dispatchEvent(Object.assign(new Event('beforeinstallprompt',{cancelable:true}),{prompt}));
  return {w,control,offer,media};
}
test('One native action at a time. Acceptance and appinstalled differ',async()=>{
  const {w,control,offer}=setup();
  let resolve, count=0;
  assert.equal(await control.request(),'help');
  assert.equal(offer(()=>{count++;return new Promise(ok=>{resolve=ok;});}),false);
  const first=control.request();
  assert.equal(count,1); assert.equal(await control.request(),'busy');
  resolve({outcome:'accepted'}); assert.equal(await first,'accepted');
  assert.equal(control.state(),'hidden');
  w.dispatchEvent(new Event('appinstalled'));assert.equal(control.state(),'hidden');
  assert.equal(count,1);
});
test('Rejection, cancellation, mode changes and teardown',async()=>{
  const {control,offer,media}=setup();
  offer(()=>Promise.reject(new Error('blocked'))); assert.equal(await control.request(),'error');
  offer(()=>({outcome:'dismissed'})); assert.equal(await control.request(),'dismissed');
  assert.equal(control.state(),'help');
  offer(()=>({outcome:'accepted'})); media.matches=true;media.dispatchEvent(new Event('change'));
  assert.equal(control.state(),'hidden');media.matches=false;assert.equal(control.state(),'help');
  control.dispose(); assert(offer(()=>{}));assert.equal(control.state(),'hidden');
  assert.equal(setup(false).control.state(),'hidden');
  assert.equal(setup(true,true).control.state(),'hidden');
});
test('Exactly breaking even never looks like a losing trial',()=>{
 const p=input();p.returnNeed='observed';
 for (const gate of Object.values(p.gates)) gate.status='pass';
 // Use the middle example, where changes across discovery channels net to zero.
 p.scenarios=[{...p.scenarios[0],channels:p.scenarios[1].channels,extraViews:0,webPageRPM:4,appPageRPM:8}];
 const result=assess(p);
 assert.equal(result.forecast[0].netDelta,0);
 assert.equal(result.forecast[0].breakEvenNetViews,0);
 assert.equal(result.decision,'controlled-trial');
});
