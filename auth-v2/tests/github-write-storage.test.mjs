import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createGithubWriteStorage} from '../staging/github-write-storage.mjs';
const a='a'.repeat(40), b='b'.repeat(40), c='c'.repeat(40), d='d'.repeat(40), e='e'.repeat(40);
const f='f'.repeat(40);
function fixture(){
  let tip=a, forceConflict=false;
  const calls=[];
  const provider=createGithubWriteStorage({
    getToken:async(repo,mode)=>{assert.equal(repo,'Submissions');return 'fixture-'+mode},
    readRoster:async()=>({members:[{id:'42',login:'fixture',role:'owner'}]}),
    mailGrants:async()=>{throw new Error('unexpected Mail read')},
    fetcher:async(raw,inits)=>{
      const url=new URL(raw);
      assert.equal(url.origin,'https://api.github.com');
      assert.equal(inits.redirect,'manual');
      const p=url.pathname.slice('/repos/Orbit-Oj/Submissions'.length);
      const body=inits.body?JSON.parse(inits.body):null;
      calls.push({p,body,auth:inits.headers.Authorization,method:inits.method});
      const obj=()=>({ref:'refs/heads/main',object:{type:'commit',sha:tip}});
      if(p==='/git/ref/heads/main')return Response.json(obj());
      if(p==='/contents/members.json'){assert.equal(url.searchParams.get('ref'),tip);return Response.json({members:[{id:'42',login:'fixture',role:'member'}]})}
      if(p==='/contents/data/state.json'){assert.equal(url.searchParams.get('ref'),tip);return Response.json({done:{}})}
      if(p==='/git/commits/'+tip)return Response.json({sha:tip,tree:{sha:b}});
      if(p==='/git/blobs')return Response.json({sha:c});
      if(p==='/git/trees'){assert.equal(body.base_tree,b);return Response.json({sha:d})}
      if(p==='/git/commits'){assert.deepEqual(body.parents,[tip]);assert.equal(body.tree,d);return Response.json({sha:e})}
      if(p==='/git/refs/heads/main'){assert.deepEqual(body,{sha:e,force:false});if(forceConflict){tip=f;return new Response(null,{status:422})}tip=e;return Response.json(obj())}
      throw new Error('unknown fixture route '+p);
    },
  });
  return {provider,calls,conflict:()=>{forceConflict=true}};
}
const files={'data/state.json':'{"done":{}}','audit/1367e387-c7c4-4464-83d9-4addc741c2f3.json':'{}'};
test('reads the exact ref and publishes one non-forced atomic commit with separately scoped tokens',async()=>{
  const {provider,calls}=fixture();
  const s=await provider.snapshot('Submissions');
  assert.equal(s.head,a);
  assert.equal(s.roster.members[0].role,'member');
  assert.equal(await provider.compareAndWrite('Submissions',a,files),true);
  assert.deepEqual(calls.slice(0,3).map(x=>x.auth),['Bearer fixture-read','Bearer fixture-read','Bearer fixture-read']);
  assert.ok(calls.slice(3).every(x=>x.auth==='Bearer fixture-write'));
  assert.equal(calls.filter(x=>x.p==='/git/refs/heads/main').length,1);
});
test('ref conflict is distinguished and forbidden repository or path cannot access provider',async()=>{
  const {provider,calls,conflict}=fixture();
  await assert.rejects(provider.snapshot('Users'));
  await assert.rejects(provider.compareAndWrite('Submissions',a,{...files,'members.json':'[]'}));
  assert.equal(calls.length,0);
  conflict();
  assert.equal(await provider.compareAndWrite('Submissions',a,files),false);
  assert.equal(await provider.compareAndWrite('Submissions',a,files),false);
});
