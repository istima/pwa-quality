import {test} from 'node:test';
import assert from 'node:assert/strict';
import {verifyUpdate,waitForWorker} from '../plugin/skills/pwa-quality/scripts/update.mjs';
import {runExample} from '../plugin/skills/pwa-quality/assets/update-example.mjs';

const base = 'http://127.0.0.1:3100/';
test('An update test cannot point at production, a secret link or credentials', async () => {
  for (const url of ['https://example.org/','http://127.0.0.1.example.org/',
    'http://user@localhost/',base+'?key=private',base+'#state']) {
    await assert.rejects(verifyUpdate(null,url,{}),/loopback/);
  }
  await assert.rejects(runExample(null,'unsupported'),/Unknown example/);
});

test('The old and new release must be explicit, distinct and testable', async () => {
  for (const [from,to] of [['','r2'],['r1','r1'],['r1',' r1'],['r1',null]]) {
    await assert.rejects(verifyUpdate(null,base,{from,to}),/distinct/);
  }
  await assert.rejects(verifyUpdate(null,base,{from:'A',to:'B'}),/method seed/);
});

test('Missing setup closes the disposable context without publishing', async () => {
  let closed = 0;
  const browser = {newContext:async()=>({
    setDefaultTimeout(){}, newPage:async()=>{throw new Error('unavailable fixture')},
    async close(){closed++}
  })};
  const options = {from:'A',to:'B'};
  for (const key of ['seed','edit','draft','finish','publish','read','offline','stopOrigin','resumeOrigin']) {
    options[key] = () => assert.fail('unexpected callback');
  }
  await assert.rejects(verifyUpdate(browser,base,options),/unavailable fixture/);
  assert.equal(closed,1);
});

test('An asynchronous false result does not mean the worker is waiting', async () => {
  let probes = 0;
  const page = {evaluate:async()=>++probes === 2};
  await waitForWorker(page,'waiting');
  assert.equal(probes,2);
  await assert.rejects(waitForWorker(page,'typo'),/Unknown worker state/);
});
