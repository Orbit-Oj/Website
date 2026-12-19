import {test} from 'node:test';
import assert from 'node:assert/strict';
import {checkBindingField,serveBindingProof} from '../staging/binding-proof.mjs';

const id='ccee8eaf-a481-4317-a2d9-8022ae096163', code='ORBIT-'+id;
const binding={id,by:'42',oj:'cf',handle:'Alice',status:'pending',at:new Date(Date.now()-1000).toISOString()};
const env={ORBIT_PREVIEW_STORAGE:'d1-durable',APP_ORIGIN:'https://orbit.example'};
const state={bindings:{'42:cf':binding}};
const roster={members:[{id:'42',login:'alice',role:'member'},{id:'43',login:'bob',role:'member'},{id:'44',login:'admin',role:'admin'}]};
const req=(origin=env.APP_ORIGIN,extra={})=>new Request(env.APP_ORIGIN+'/api/oj/binding-proof',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({ticket:id,...extra})});
const cf=(u)=>Response.json({status:'OK',result:[u]});
const at=(inner,title='Alice')=>new Response('<title>'+title+' - AtCoder</title><table>'+inner+'</table>',{headers:{'Content-Type':'text/html'}});
const affiliation=s=>'<tr><th class="no-break">Affiliation</th><td class="break-all">'+s+'</td></tr>';
const storage={snapshot:async()=>({roster,state})};
const budget=async()=>({allowed:true});
test('CF checks the exact public organization of the requested current handle only',async()=>{
  assert.equal(await checkBindingField(binding,async(u,o)=>{
    assert.equal(String(u),'https://codeforces.com/api/user.info?handles=Alice&checkHistoricHandles=false');
    assert.equal(o.credentials,'omit'); assert.equal(o.redirect,'error');
    return cf({handle:'alice',organization:code});
  }),true);
  assert.equal(await checkBindingField(binding,async()=>cf({handle:'Alice',organization:code+'9',city:code})),false);
  await assert.rejects(checkBindingField(binding,async()=>cf({handle:'Other',organization:code})));
});
test('AtCoder compares only Affiliation, rejects account substitution and duplicate cells',async()=>{
  const a={...binding,oj:'at'};
  assert.equal(await checkBindingField(a,async(u,o)=>{
    assert.equal(String(u),'https://atcoder.jp/users/Alice?lang=en');assert.equal(o.credentials,'omit');
    return at(affiliation(code));
  }),true);
  assert.equal(await checkBindingField(a,async()=>at(affiliation('Club')+'<td>'+code+'</td>')),false);
  assert.equal(await checkBindingField(a,async()=>at(affiliation(code)+affiliation(code))),false);
  await assert.rejects(checkBindingField(a,async()=>at(affiliation(code),'Different')));
});
test('only the applicant can finalize a match or submit a manual request',async()=>{
  let calls=0,writes=[]
  const fetcher=async()=>{calls++;return cf({handle:'Alice',organization:code});};
  const store={...storage,approveBindingProof:async(b,manual)=>{writes.push([b.id,Boolean(manual)]);return manual?'requested':'bound';}}
  assert.equal((await serveBindingProof(req(),env,{github_id:43},store,fetcher,budget)).status,404);
  assert.equal((await serveBindingProof(req('https://else.example'),env,{github_id:42},store,fetcher,budget)).status,403);
  assert.equal(calls,0);
  assert.deepEqual(await (await serveBindingProof(req(),env,{github_id:44},store,fetcher,budget)).json(),{matched:true,bound:false});
  assert.equal(writes.length,0);
  assert.deepEqual(await (await serveBindingProof(req(),env,{github_id:42},store,fetcher,budget)).json(),{matched:true,bound:true});
  assert.deepEqual(writes,[[id,false]]);
  assert.equal((await serveBindingProof(req(env.APP_ORIGIN,{action:'manual'}),env,{github_id:44},store,fetcher,budget)).status,404);
  assert.deepEqual(await (await serveBindingProof(req(env.APP_ORIGIN,{action:'manual'}),env,{github_id:42},store,fetcher,budget)).json(),{requested:true});
  assert.deepEqual(writes,[[id,false],[id,true]]);
  assert.equal(calls,2);
});
test('mismatch never writes or automatically sends for review',async()=>{
  const store={...storage,approveBindingProof:async()=>assert.fail('unexpected write')};
  const response=await serveBindingProof(req(),env,{github_id:42},store,async()=>cf({handle:'Alice'}),budget);
  assert.deepEqual(await response.json(),{matched:false,bound:false});
});
test('rate limit and pending request changes do not imply verification',async()=>{
  const get=async()=>cf({handle:'Alice',organization:code});
  assert.equal((await serveBindingProof(req(),env,{github_id:42},storage,get,async()=>({allowed:false,retryAfter:20}))).status,429);
  let read=0;
  const moved={snapshot:async()=>({roster,state:read++?{bindings:{}}:state})};
  assert.equal((await serveBindingProof(req(),env,{github_id:42},moved,get,budget)).status,409);
});
