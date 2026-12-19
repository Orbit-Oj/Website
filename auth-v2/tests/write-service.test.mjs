import {test} from 'node:test';
import assert from 'node:assert/strict';
import {empty,request} from '../../lib/core.mjs';
import {executeOrbitWrite} from '../staging/write-service.mjs';

const member={id:'42',login:'pilot',role:'member',links:{}};
const staff={id:'77',login:'staff',role:'admin',links:{}};
const sample=()=>request('record',{task:'O1001',language:'C++17',code:'int main(){}'});
function mocked(scope='Submissions',mailAllowedIds=[]){
  let state=empty(scope), head='head1', calls=0;
  let roster={members:[member,staff]};
  const attempts=[];
  return {
    snapshot:async repo=>{assert.equal(repo,scope);calls++;return {head,state,roster,mailAllowedIds}},
    compareAndWrite:async (repo,expected,files)=>{
      assert.equal(repo,scope);assert.equal(expected,head);
      attempts.push(files);state=JSON.parse(files['data/state.json']);head='head'+(attempts.length+1);return true;
    },
    count:()=>calls, state:()=>state, attempts, setRoster:v=>{roster={members:v}},
  };
}
test('write actor comes only from the verified session and preserves actor audit and duplicate IDs',async()=>{
  const storage=mocked(), req=sample(), body={scope:'Submissions',request:req};
  assert.equal((await executeOrbitWrite({body,storage})).status,401);
  assert.equal((await executeOrbitWrite({session:{id:'42'},body:{...body,actor:'77'},storage})).status,400);
  assert.equal((await executeOrbitWrite({session:{id:'42'},body:{...body,request:{...req,actor:'77'}},storage})).status,400);
  assert.equal(storage.count(),0);
  const a=await executeOrbitWrite({session:{id:'42',role:'owner'},body,storage});
  assert.equal(a.status,200);assert.equal(storage.state().done[req.id].actor,'42');
  const files=storage.attempts[0];
  assert.equal(JSON.parse(files['audit/'+req.id+'.json']).actor,'42');
  assert.equal((await executeOrbitWrite({session:{id:'42'},body,storage})).status,200);
  assert.equal((await executeOrbitWrite({session:{id:'77'},body,storage})).status,422);
  assert.equal(storage.attempts.length,1);
});
test('canonical roster and separate mail access gate all writes',async()=>{
  const storage=mocked('Mail'), body={scope:'Mail',request:request('read',{thread:'d-42-77',seq:1})};
  assert.deepEqual((await executeOrbitWrite({session:{id:'77'},body,storage})).body,{error:'mail_not_granted'});
  storage.setRoster([staff]);
  assert.deepEqual((await executeOrbitWrite({session:{id:'42'},body,storage})).body,{error:'not_a_member'});
  assert.equal(storage.attempts.length,0);
});
test('an atomic write retries a concurrent update without retrying unknown failures',async()=>{
  const storage=mocked(), real=storage.compareAndWrite;
  let tries=0;
  storage.compareAndWrite=async (...args)=>++tries===1?false:real(...args);
  const body={scope:'Submissions',request:sample()};
  assert.equal((await executeOrbitWrite({session:{id:'42'},body,storage})).status,200);
  assert.equal(tries,2);
  assert.equal(storage.attempts.length,1);
  storage.compareAndWrite=async()=>undefined;
  const second=await executeOrbitWrite({session:{id:'42'},body:{...body,request:sample()},storage});
  assert.equal(second.status,503);
});
