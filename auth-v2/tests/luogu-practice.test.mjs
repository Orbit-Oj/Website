import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseLuoguPractice,serveLuoguPractice} from '../staging/luogu-practice.mjs';
import {empty,request} from '../../lib/core.mjs';
const actor='42', uid='1579929';
const sample=(given=uid)=>'<script id="lentille-context" type="application/json">'+
  JSON.stringify({status:200,data:{user:{uid:Number(given),other:'not imported'},passed:[{pid:'P1001',name:'not imported'},{pid:'P1001'},{pid:'B2001'},{pid:'CF1A'}],submitted:[{pid:'P1001'},{pid:'P1002'}]}})+'</script>';
test('practice parser verifies identity, deduplicates and never exposes submission metadata',()=>{
  assert.deepEqual(parseLuoguPractice(sample(),uid),{passed:['B2001','P1001'],attempted:['P1002']});
  assert.throws(()=>parseLuoguPractice(sample('123'),uid));
  assert.throws(()=>parseLuoguPractice(sample()+sample(),uid));
  assert.throws(()=>parseLuoguPractice('<html>Forbidden</html>',uid));
});
test('click imports exactly one fixed public practice page; duplicate, unauthenticated, unbound, rate-limited and blocked cannot overwrite',async()=>{
  let count=0,current=empty('Submissions'),bind=false,allow=true,blocked=false,revision=0;
  let quota=0;
  const env={APP_ORIGIN:'https://test-oj.example',ORBIT_PREVIEW_STORAGE:'d1-durable',ORBIT_LUOGU_PRACTICE_IMPORT:'enabled',
    DB:{prepare:()=>({bind:()=>({first:async()=>{quota++;return allow?{actor:42}:null}})})}};
  const fetcher=async(url,opt)=>{
    count++;assert.equal(url,'https://www.luogu.com.cn/user/1579929/practice');assert.equal(opt.method,'GET');assert.equal(opt.redirect,'manual');
    assert.equal(new Headers(opt.headers).has('Cookie'),false);
    return new Response(blocked?'no':sample(),{status:blocked?403:200,headers:{'Content-Type':'text/html'}});
  };
  const storage={
    async snapshot(scope){assert.equal(scope,'Submissions');return {head:String(revision),state:{...structuredClone(current),bindings:bind?{'42:lg':{oj:'lg',by:actor,status:'approved',handle:uid}}:{}},roster:{members:[{id:actor,login:'alice',role:'member'}]}};},
    async compareAndWrite(scope,head,files){assert.equal(head,String(revision));revision++;current=JSON.parse(files['data/state.json']);return true;},
  };
  const call=(body,options={})=>serveLuoguPractice(new Request(env.APP_ORIGIN+'/api/oj/luogu-practice',{method:'POST',
    headers:{Origin:options.origin??env.APP_ORIGIN,'Content-Type':'application/json'},body:JSON.stringify(body)}),env,
    options.anon?null:{github_id:42},storage,fetcher);
  const a={id:request('irrelevant',{}).id};
  assert.equal((await call(a,{anon:true})).status,401);
  assert.equal((await call(a,{origin:'https://external.example'})).status,403);
  assert.equal((await call(a)).status,403);assert.equal(count,0);
  bind=true;
  assert.equal((await call({...a,uid:'123'})).status,400);
  const ok=await call(a);assert.equal(ok.status,200);assert.equal(revision,1);assert.equal(count,1);
  assert.deepEqual(current.practice['42:lg'].passed,['B2001','P1001']);
  assert.equal(current.practice['42:lg'].origin,'luogu-public-practice');
  assert.equal((await call(a)).status,200);assert.equal(count,1);
  allow=false;
  assert.equal((await call({id:request('',{}).id})).status,429);assert.equal(count,1);
  allow=true;blocked=true;
  assert.equal((await call({id:request('',{}).id})).status,502);assert.equal(revision,1);
  assert.equal(quota,3);
});
