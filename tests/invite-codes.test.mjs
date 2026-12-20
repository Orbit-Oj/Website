import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {serveInviteCodes,redeemInvite,inviteDigest,invitesReady,readInviteStart} from '../auth-v2/staging/invite-codes.mjs';

test('invite codes: roles, concurrent use limits, expiry, revoke, idempotency and no plaintext',async t=>{
  let DatabaseSync;try{({DatabaseSync}=await import('node:sqlite'))}catch{t.skip('node:sqlite unavailable');return}
  const raw=new DatabaseSync(':memory:');t.after(()=>raw.close());
  const db={prepare(sql){const bind=(...args)=>({async first(){return raw.prepare(sql).get(...args)??null},async all(){return {results:raw.prepare(sql).all(...args)}}});return {...bind(),bind}}};
  for(const name of ['0001_auth.sql','0004_clean_durable.sql','0005_enrollment.sql','0009_member_permissions.sql'])raw.exec(readFileSync(new URL('../auth-v2/migrations/'+name,import.meta.url),'utf8'));
  const now=Math.floor(Date.now()/1000),origin='https://orbit.test',secret='fixture-secret';
  const env={ORBIT_OAUTH_ENROLLMENT:'owner-review-v1',ORBIT_PREVIEW_STORAGE:'d1-durable',DB:db,GITHUB_CLIENT_SECRET:secret};
  assert.equal(await invitesReady(env),false);
  raw.exec(readFileSync(new URL('../auth-v2/migrations/0012_invite_codes.sql',import.meta.url),'utf8'));
  assert.equal(await invitesReady(env),true);
  assert.equal(await invitesReady({...env,ORBIT_INVITES:'disabled'}),false);
  raw.exec("INSERT INTO orbit_v2_members VALUES(41,'owner',1),(42,'admin',1),(43,'member',1),(44,'member',1)");
  raw.exec("INSERT INTO orbit_v2_enrollment VALUES(43,'ordinary','approved',1,2,41),(44,'moderator','approved',1,2,41)");
  raw.exec("INSERT INTO orbit_v2_member_permissions VALUES(44,1,1,1,1,1,1,1,41,100)");
  const roster={members:[{id:'41',role:'owner',login:'owner'},{id:'42',role:'admin',login:'admin'},{id:'43',role:'member',login:'ordinary'},{id:'44',role:'admin',login:'moderator'}]};
  for(const id of [41,42,43,44])raw.prepare("INSERT INTO orbit_v2_sessions VALUES(?,?,?,?)").run(String(id).padEnd(43,'x'),id,'user',now+3600);
  const readRoster=async()=>roster;
  async function call(actor,payload=null,requestOrigin=origin){
    const r=await serveInviteCodes(new Request(origin+'/api/oj/invite-codes',payload?{method:'POST',headers:{Origin:requestOrigin,'Content-Type':'application/json'},body:JSON.stringify({actor:String(actor),...payload})}:{}),
      {db,origin,secret,readRoster,session:{github_id:actor,session_hash:String(actor).padEnd(43,'x'),role:roster.members.find(m=>m.id===String(actor))?.role},memberPolicy:true});
    assert.match(r.headers.get('Cache-Control'),/no-store/);
    return {status:r.status,body:await r.json()};
  }
  const create=(actor,code,maxUses=2,expiresAt=now+3600)=>call(actor,{op:'create',code,maxUses,expiresAt});
  assert.equal((await create(43,'ordinary-code')).status,403);
  assert.equal((await create(41,'short')).status,400);
  assert.equal((await create(41,'past-code',2,now-1)).status,400);
  assert.equal((await call(41,{actor:'42',op:'create',code:'wrong-actor',maxUses:1,expiresAt:now+100})).status,403);
  assert.equal((await call(41,{op:'create',code:'bad-origin',maxUses:1,expiresAt:now+100},'https://evil.test')).status,403);
  const one=await create(41,'owner-invite',1),two=await create(42,'admin-invite',2),special=await create(44,'special-invite',1);
  assert.equal(one.status,201);assert.equal(two.status,201);assert.equal(special.status,201);
  assert.equal((await create(42,'owner-invite')).status,409);
  assert.equal((await call(41)).body.items.length,3);assert.equal((await call(42)).body.items.length,1);
  assert.equal((await call(42,{op:'disable',id:one.body.id})).status,409);
  assert.doesNotMatch(JSON.stringify((await call(41)).body),/owner-invite|code_digest/);
  const digest=code=>inviteDigest(secret,code);
  const redeem=async(code,id,at=now)=>redeemInvite({db,codeDigest:await digest(code),user:{id,login:'user-'+id},readRoster,memberPolicy:true,now:at});
  assert.notEqual(await digest('owner-invite'),await inviteDigest('another-secret','owner-invite'));
  assert.equal(await redeem('owner-invite',43),'already_approved');
  const race=await Promise.all([redeem('owner-invite',51),redeem('owner-invite',52)]);
  assert.equal(race.filter(x=>x==='approved').length,1);
  const joined=race[0]==='approved'?51:52,missed=joined===51?52:51;
  assert.equal(raw.prepare('SELECT role FROM orbit_v2_members WHERE github_id=?').get(joined).role,'member');
  assert.equal(raw.prepare('SELECT state FROM orbit_v2_enrollment WHERE github_id=?').get(joined).state,'approved');
  assert.equal(raw.prepare('SELECT github_id FROM orbit_v2_enrollment WHERE github_id=?').get(missed),undefined);
  assert.equal(await redeem('owner-invite',joined),'already_approved');
  assert.equal((await call(41)).body.items.find(x=>x.id===one.body.id).used,1);
  // An existing pending request may be approved by invite; rejected/revoked
  // accounts cannot bypass a previous moderation decision.
  raw.exec("INSERT INTO orbit_v2_enrollment VALUES(60,'pending-user','pending',1,NULL,NULL),(61,'rejected-user','rejected',1,2,41)");
  assert.equal(await redeem('admin-invite',60),'approved');
  assert.equal(await redeem('admin-invite',61),'invalid');
  assert.equal(await redeem('admin-invite',62,now+7200),'invalid');
  assert.equal((await call(41,{op:'disable',id:two.body.id})).status,200);
  assert.equal(await redeem('admin-invite',62),'invalid');
  assert.equal(raw.prepare('SELECT active FROM orbit_v2_members WHERE github_id=60').get().active,1);
  // The owner may disable any code, but an administrator cannot change another's.
  raw.exec('UPDATE orbit_v2_member_permissions SET special_admin=0,revision=2 WHERE github_id=44');
  assert.equal(await redeem('special-invite',65),'invalid');
  assert.equal((await create(44,'no-longer-admin')).status,403);
  for(let i=0;i<5;i++)assert.equal(await redeem('invalid-code',66),'invalid');
  assert.equal(await redeem('special-invite',66),'rate_limited');
  assert.equal(raw.prepare('SELECT count(*) n FROM orbit_v2_invite_codes WHERE code_digest=?').get('owner-invite').n,0);
  const start=body=>new Request(origin+'/auth/start',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body});
  assert.equal(await readInviteStart(start('invite=owner-invite')),'owner-invite');
  assert.equal(await readInviteStart(start('invite=owner-invite&invite=another-code')),null);
  assert.equal(await readInviteStart(start('invite=short')),null);
});
