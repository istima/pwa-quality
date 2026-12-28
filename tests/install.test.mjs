import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createInstallController} from '../plugin/skills/pwa-quality/assets/install.mjs';

function setup(install, {id='/reader/',secure=true,frame=false,standalone=false} = {}) {
  const media=Object.assign(new EventTarget(),{matches:standalone});
  const win=Object.assign(new EventTarget(),{
    isSecureContext:secure, location:{origin:'https://example.org'}, navigator:{install}, matchMedia:()=>media
  });
  win.top=frame ? {} : win;
  const app=createInstallController(win,{manifestId:id});
  const offer=(prompt,userChoice)=>win.dispatchEvent(Object.assign(
    new Event('beforeinstallprompt',{cancelable:true}),{prompt,userChoice}));
  return {win,app,offer};
}

test('Web Install wins synchronously, with no URL or duplicate prompt, and may only have opened the app',async()=>{
  const calls=[],states=[];
  let finish;
  const {app,win,offer}=setup(function(...args){
    assert.equal(this,win.navigator);
    calls.push(args);
    return new Promise(resolve=>{finish=resolve;});
  });
  app.subscribe(state=>states.push(state));
  offer(()=>calls.push('fallback'));
  const first=app.request();
  assert.deepEqual(calls,[[]]);
  assert.equal(await app.request(),'busy');
  finish({});
  assert.equal(await first,'installed-or-opened');
  assert.deepEqual(states,['native','native','busy','hidden']);
  assert.equal(offer(()=>calls.push('late')),true);
  assert.equal(await app.request(),'hidden');
  assert.deepEqual(calls,[[]]);
});

test('Abort leaves the button available and never chains a second dialog',async()=>{
  let calls=0;
  const {app,offer}=setup(async()=>{
    if(++calls===1)throw new DOMException('Canceled','AbortError');
    return {};
  });
  offer(()=>assert.fail('Unexpected fallback'));
  assert.equal(await app.request(),'aborted');
  assert.equal(app.state(),'native');
  assert.equal(calls,1);
  assert.equal(await app.request(),'installed-or-opened');
  assert.equal(calls,2);
});

test('Web Install failure preserves one previous event for a new gesture',async()=>{
  const calls=[];
  const {app,offer}=setup(()=>{calls.push('install');throw new Error('Missing manifest');});
  offer(()=>{calls.push('prompt');}, Promise.resolve({outcome:'dismissed'}));
  assert.equal(await app.request(),'error');
  assert.deepEqual(calls,['install']);
  assert.equal(app.state(),'native');
  assert.equal(await app.request(),'dismissed');
  assert.equal(await app.request(),'help');
  assert.deepEqual(calls,['install','prompt']);
});

test('Missing, invalid or cross-origin id never enables direct Web Install',async()=>{
  for(const id of [null, '', ' ', true, '//outside.example/', 'https://user@example.org/', 'data:,x', 'http://[']){
    const {app,offer}=setup(()=>assert.fail('Unsafe direct install'),{id});
    assert.equal(app.state(),'help');
    offer(async()=>({outcome:'accepted'}));
    assert.equal(await app.request(),'accepted');
  }
  const {win}=setup(async()=>({}));
  assert.equal(createInstallController(win).state(),'help');
  assert.equal(setup(true).app.state(),'help');
  assert.equal(setup(async()=>({}),{id:'https://example.org/reader/'}).app.state(),'native');
});

test('Insecure, embedded and standalone contexts never prompt or suppress browser UI',async()=>{
  for(const options of [{secure:false},{frame:true},{standalone:true}]){
    const {app,offer}=setup(()=>assert.fail('Unexpected install'),options);
    assert.equal(offer(()=>assert.fail('Unexpected prompt')),true);
    assert.equal(await app.request(),options.frame?'help':'hidden');
  }
});

test('Incomplete and failed implementations do not manufacture an installation',async()=>{
  const {app,offer}=setup(()=>undefined);
  assert.equal(await app.request(),'unknown');
  assert.equal(await app.request(),'help');
  offer(async()=>({outcome:'unsupported'}));
  assert.equal(await app.request(),'unknown');
  const broken=setup(()=>Promise.reject(new Error('Unsupported')));
  assert.equal(await broken.app.request(),'error');
  assert.equal(broken.app.state(),'help');
});
