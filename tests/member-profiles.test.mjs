import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {serveMemberProfile} from '../auth-v2/staging/member-profiles.mjs';

test('member homepage privacy is enforced by server; profile changes are independent of submissions',async t=>{
  let DatabaseSync;try{({DatabaseSync}=await import('node:sqlite'));}catch{t.skip('node:sqlite unavailable');return;}
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  for(const name of ['0001_auth.sql','0004_clean_durable.sql','0005_enrollment.sql','0009_member_permissions.sql']){
    db.exec(readFileSync(new URL('../auth-v2/migrations/'+name,import.meta.url),'utf8'));
  }
  db.exec("INSERT INTO orbit_v2_members VALUES (42,'member',1),(43,'member',1),(41,'owner',1),(44,'admin',1)");
  db.exec("INSERT INTO orbit_v2_enrollment VALUES (42,'alice','approved',1,2,41),(43,'bob','approved',1,2,41)");
  for(const id of [41,42,43,44])db.prepare('INSERT INTO orbit_v2_sessions VALUES (?,?,?,?)').run('session-'+id,id,'member',Math.floor(Date.now()/1000)+3600);
  const d1={prepare(query){
    return {bind(...args){return {query,args,async first(){return db.prepare(query).get(...args)??null}}}}
  },async batch(statements){
    db.exec('BEGIN');try{
      const data=statements.map(({query,args})=>({results:db.prepare(query).all(...args)}));db.exec('COMMIT');return data;
    }catch(e){db.exec('ROLLBACK');throw e;}
  }};
  const roster={members:[{id:'41',login:'owner',role:'owner'},{id:'42',login:'alice',role:'member'},{id:'43',login:'bob',role:'member'},{id:'44',login:'admin',role:'admin'}]};
  const origin='https://orbit.test',path='/api/oj/member-profile';
  async function req(actor=42,query='',payload=null,requestOrigin=origin){
    const r=await serveMemberProfile(new Request(origin+path+query,payload?{method:'POST',headers:{Origin:requestOrigin,'Content-Type':'application/json'},body:JSON.stringify({actor:String(actor),...payload})}:{}),
      {db:d1,origin,session:{github_id:actor,session_hash:'session-'+actor,role:roster.members.find(m=>m.id===String(actor))?.role},readRoster:async()=>roster,memberPolicy:true});
    assert.match(r.headers.get('Cache-Control'),/no-store/);
    return {status:r.status,body:await r.json()};
  }
  const defaults={bio:true,favorites:true,problemStats:true,bindings:true};
  assert.deepEqual((await req()).body.profile.visibility,defaults);
  assert.equal((await req(77,'?id=42')).status,403);
  const put=(kind,key,owner,payload)=>db.prepare("INSERT INTO orbit_v2_live_items VALUES ('Submissions',?,?,?,?)").run(kind,key,owner,JSON.stringify(payload));
  put('bindings','42:cf','42',{oj:'cf',by:'42',status:'approved',handle:'AliceCF'});
  put('bindings','42:lg','42',{oj:'lg',by:'42',status:'approved',handle:'123'});
  put('bindings','42:at','42',{oj:'at',by:'42',status:'pending',handle:'PRIVATE_PENDING'});
  put('bindings','42:ybt','42',{oj:'ybt',by:'42',status:'approved',handle:'Uid99',ownershipVerified:false});
  put('records','cf-1','43',{oj:'cf',handle:'alicecf',task:'CF100A',result:'AC',source:'PRIVATE_CODE'});
  put('records','cf-2','42',{oj:'cf',handle:'AliceCF',task:'CF100A',result:'AC'});
  put('records','cf-3','42',{oj:'cf',handle:'AliceCF',task:'CF100B',result:'WA'});
  put('records','cf-4','43',{oj:'cf',handle:'BobCF',task:'CF999A',result:'AC'});
  put('records','at-1','42',{oj:'at',handle:'PRIVATE_PENDING',task:'abc001_a',result:'AC'});
  put('practice','42:lg','42',{handle:'123',passed:['P1001','P1002']});
  assert.equal((await req(42,'',{op:'bio',bio:'<b>hello</b>'})).status,200);
  assert.equal((await req(42,'',{op:'progress',changes:[
    {kind:'favorites',id:'P1001',enabled:true},
    {kind:'markedDone',id:'P1001',enabled:true},
    {kind:'markedDone',id:'P1003',enabled:true}
  ]})).status,200);
  const view=await req(43,'?id=42');
  assert.equal(view.status,200);assert.equal(view.body.bio,'<b>hello</b>');
  assert.deepEqual(view.body.favorites,['P1001']);
  assert.deepEqual(view.body.stats,{submissions:3,accepted:3,completed:4,platforms:[{oj:'cf',accepted:1},{oj:'lg',accepted:2}]});
  assert.deepEqual(view.body.bindings.map(x=>x.oj).sort(),['cf','lg']);
  assert.doesNotMatch(JSON.stringify(view.body),/PRIVATE_CODE|PRIVATE_PENDING|markedDone|Uid99/);
  assert.equal((await req(43,'?id=42',{op:'bio',bio:'changed by someone else'})).status,400);
  assert.equal((await req(42,'',{actor:'43',op:'bio',bio:'wrong session'})).status,403);
  assert.equal((await req(42,'?self=43')).status,403);
  assert.equal((await req(42,'',{op:'bio',bio:'bad origin'},'https://evil.test')).status,403);
  assert.equal((await req(42,'',{op:'privacy',visibility:{...defaults,other:true}})).status,400);
  assert.equal((await req(42,'',{op:'privacy',visibility:{bio:false,favorites:false,problemStats:false,bindings:false}})).status,200);
  for(const reader of [42,43,44]){
    const hidden=await req(reader,'?id=42');
    assert.deepEqual(hidden.body,{member:{id:'42',login:'alice',role:'member'}});
  }
  const ownerView=await req(41,'?id=42');
  assert.equal(ownerView.body.ownerInspection,true);
  assert.deepEqual(ownerView.body.hiddenFields,Object.keys(defaults));
  assert.equal(ownerView.body.bio,'<b>hello</b>');
  assert.deepEqual(ownerView.body.favorites,['P1001']);
  assert.equal(ownerView.body.stats.completed,4);
  // A stale canonical owner session cannot bypass privacy after role demotion.
  db.exec("UPDATE orbit_v2_members SET role='admin' WHERE github_id=41");
  assert.deepEqual((await req(41,'?id=42')).body,{member:{id:'42',login:'alice',role:'member'}});
  db.exec("UPDATE orbit_v2_members SET role='owner' WHERE github_id=41");
  assert.equal((await req()).body.profile.bio,'<b>hello</b>');
  assert.deepEqual((await req()).body.profile.favorites,['P1001']);
  await req(42,'',{op:'progress',changes:[{kind:'favorites',id:'P1001',enabled:false},{kind:'favorites',id:'P1002',enabled:true}]});
  assert.deepEqual((await req()).body.profile.favorites,['P1002']);
  await req(42,'',{op:'privacy',visibility:{...defaults,bio:false}});
  const reopened=await req(43,'?id=42');
  assert.equal(reopened.body.bio,undefined);assert.deepEqual(reopened.body.favorites,['P1002']);
  assert.equal(db.prepare("SELECT revision FROM orbit_v2_live_heads WHERE scope='Submissions'").get().revision,'3000000000000000000000000000000000000000');
  // Permission change or membership revocation must apply immediately, even
  // if the canonical roster read raced and still lists that member.
  db.exec("INSERT INTO orbit_v2_member_permissions VALUES (42,1,0,0,1,1,1,1,41,100)");
  assert.equal((await req(43,'?id=42')).status,404);
  assert.equal((await req(42)).status,401);
  assert.equal((await req(42,'',{op:'bio',bio:'not allowed'})).status,401);
  db.exec("UPDATE orbit_v2_member_permissions SET basic_access=1, revision=2 WHERE github_id=42; UPDATE orbit_v2_members SET active=0 WHERE github_id=42");
  assert.equal((await req(43,'?id=42')).status,404);
});
