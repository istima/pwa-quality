import test from 'node:test';
import assert from 'node:assert/strict';
import {verifyTransfer,verifyReplay,verifyOfflineTask} from '../plugin/skills/pwa-quality/scripts/journey.mjs';

function ledger(duplicate=false) {
 const rows=[];
 return {
  expected:{id:'trial-1',dueDay:8},
  submit:async({id,loseReply})=>{
   if(!rows.some(r=>r.id===id)||duplicate) rows.push({id,dueDay:8});
   return loseReply?'unknown':'confirmed';
  },
  inspect:async()=>structuredClone(rows)
 };
}
test('Lost receipt after commit is distinct from retrying a failed request',async()=>{
 assert.equal((await verifyReplay(ledger())).commits,1);
 await assert.rejects(verifyReplay(ledger(true)),/duplicate/);
 await assert.rejects(verifyReplay({...ledger(),submit:async()=>'unknown'}),/Missing/);
});
test('Journey probes do not accept real websites or links with query data',async()=>{
 for(const url of ['https://example.org','http://user@localhost/','http://localhost/?session=1']){
   await assert.rejects(verifyOfflineTask(null,url,{}),/loopback/);
   await assert.rejects(verifyTransfer(null,url,{}),/loopback/);
 }
});
