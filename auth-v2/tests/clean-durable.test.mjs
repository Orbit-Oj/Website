import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash,generateKeyPairSync} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {Miniflare} from 'miniflare';
import {createD1DurableStorage} from '../staging/clean-durable.mjs';
import {executeOrbitWrite} from '../staging/write-service.mjs';
import {applyRequest} from '../../lib/core.mjs';

const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const head0='3000000000000000000000000000000000000000';
const asHash=s=>createHash('sha256').update(s).digest('base64url');
const time='2026-12-19T10:00:00Z';
const roster={members:[{id:'42',login:'alice',role:'owner'},{id:'43',login:'bob',role:'admin'},{id:'44',login:'carol',role:'member'}]};
const code='//'+('x'.repeat(29000))+'\nint main(){}';
const record=(n,text=code)=>({id:id(n),op:'record',p:{task:'P1001',language:'C++17',code:text}});
const roles={'42':'member','43':'admin','44':'member'};
const reqSession=a=>({github_id:a,session_hash:asHash(a),role:roles[a]});

test('clean durable storage on real D1',async t=>{
  const mf=new Miniflare({script:'export default {fetch(){return new Response(null)}}',modules:true,compatibilityDate:'2025-11-01',d1Databases:['DB']});
  t.after(()=>mf.dispose());
  const db=await mf.getD1Database('DB');
  for(const file of ['0001_auth.sql','0003_isolated_preview.sql','0004_clean_durable.sql']){
    const sql=await readFile(new URL('../migrations/'+file,import.meta.url),'utf8');
    for(const stmt of sql.replace(/^--.*$/gm,'').trim().split(/;\s*(?=(?:CREATE|INSERT)\b|$)/i).filter(Boolean))await db.prepare(stmt).run();
  }
  const enroll=async a=>{
    await db.prepare('INSERT OR REPLACE INTO orbit_v2_members VALUES (?,?,1)').bind(+a,roles[a]).run();
    await db.prepare('INSERT OR REPLACE INTO orbit_v2_sessions VALUES (?,?,?,?)').bind(asHash(a),+a,roster.members.find(m=>m.id===a).login,Math.floor(Date.now()/1000)+3600).run();
  };
  for(const a of Object.keys(roles))await enroll(a);
  await db.prepare("UPDATE orbit_v2_preview_data SET state=json_set(state,'$.records.old','lab data') WHERE scope='Submissions'").run();
  let grants=['42','43','44'];
  const factory=a=>createD1DurableStorage({db,readRoster:async()=>structuredClone(roster),mailGrants:async()=>grants,session:reqSession(a)});
  async function write(a,scope,request){
    const store=factory(a);
    const storage={snapshot:s=>store.snapshot(s,{request}),compareAndWrite:(...x)=>store.compareAndWrite(...x)};
    return executeOrbitWrite({session:{id:a},body:{scope,request},storage,now:()=>time});
  }
  async function prepare(a,request,scope='Submissions') {
    const s=factory(a), snap=await s.snapshot(scope,{request});
    const r=await applyRequest({scope,actor:a,roster:snap.roster,state:snap.state,req:request,now:time});
    return {s,snap,r};
  }
  await t.test('fresh namespaces ignore synthetic demo rows; no global blob capacity',async()=>{
    const first=await factory('42').snapshot('Submissions');assert.equal(first.head,head0);assert.deepEqual(first.state.records,{});
    for(let n=1;n<=30;n++)assert.equal((await write('42','Submissions',record(n))).status,200);
    const tally=await db.prepare("SELECT count(*) AS n,sum(length(data)) AS b FROM orbit_v2_live_files WHERE scope='Submissions' AND path LIKE 'code/%'").first();
    assert.equal(tally.n,30);assert.ok(tally.b>768*1024);
    const source=factory('43'), snap=await source.snapshot('Submissions');
    assert.equal(await source.readArchiveSource(snap.head,id(2)),code);
    await assert.rejects(source.readArchiveSource(snap.head,'../../private'));
    await assert.rejects(source.readArchiveSource(head0,id(2)));
    const original=await write('42','Submissions',record(3));assert.equal(original.status,200);
    assert.equal((await write('42','Submissions',record(3,'int main(){}'))).status,422);
    assert.equal((await write('43','Submissions',record(3))).status,422);
    assert.equal((await db.prepare("SELECT json_extract(state,'$.records.old') AS old FROM orbit_v2_preview_data WHERE scope='Submissions'").first()).old,'lab data');
  });
  await t.test('two writers race; stale head and session revocation do not leave partial data',async()=>{
    const p=await prepare('42',record(101)),q=await prepare('43',record(102));
    assert.equal(p.snap.head,q.snap.head);
    assert.equal(await p.s.compareAndWrite('Submissions',p.snap.head,p.r.files),true);
    assert.equal(await q.s.compareAndWrite('Submissions',q.snap.head,q.r.files),false);
    assert.equal((await db.prepare('SELECT data FROM orbit_v2_live_files WHERE path=?').bind('code/'+id(102)+'.txt').first()),null);
    assert.equal((await write('43','Submissions',record(102))).status,200);
    const x=await prepare('42',record(103));
    await db.prepare('DELETE FROM orbit_v2_sessions WHERE session_hash=?').bind(asHash('42')).run();
    assert.equal(await x.s.compareAndWrite('Submissions',x.snap.head,x.r.files),false);
    await assert.rejects(factory('42').snapshot('Submissions'));
    assert.equal((await db.prepare('SELECT data FROM orbit_v2_live_files WHERE path=?').bind('code/'+id(103)+'.txt').first()),null);
    await enroll('42');
  });
  await t.test('SQL failure rolls back the CAS and derived rows together',async()=>{
    const x=await prepare('42',record(104));
    await db.prepare("INSERT INTO orbit_v2_live_files VALUES ('Submissions',?,?)").bind('audit/'+id(104)+'.json','fixture existing protected audit').run();
    await assert.rejects(x.s.compareAndWrite('Submissions',x.snap.head,x.r.files));
    assert.equal((await factory('42').snapshot('Submissions')).head,x.snap.head);
    assert.equal((await db.prepare('SELECT data FROM orbit_v2_live_files WHERE path=?').bind('code/'+id(104)+'.txt').first()),null);
  });
  await t.test('narrow binding transitions and D1 role demotion checked inside commit',async()=>{
    const bind={id:id(160),op:'bind',p:{oj:'cf',handle:'AliceCF'}};
    assert.equal((await write('42','Submissions',bind)).status,200);
    const narrow=await factory('42').snapshot('Submissions',{bindingProof:bind.id});
    assert.deepEqual(Object.keys(narrow.state.bindings),['42:cf']);
    assert.deepEqual(narrow.state.records,{});
    assert.deepEqual((await factory('44').snapshot('Submissions',{bindingProof:bind.id})).state.bindings,{});
    const review={id:id(161),op:'review',p:{ticket:bind.id,accept:true}};
    assert.equal((await write('42','Submissions',review)).status,422);
    const accepted=await prepare('43',review);
    await db.prepare("UPDATE orbit_v2_members SET role='member' WHERE github_id=43").run();
    assert.equal(await accepted.s.compareAndWrite('Submissions',accepted.snap.head,accepted.r.files),false);
    assert.equal((await factory('42').snapshot('Submissions')).state.bindings['42:cf'].status,'pending');
    await db.prepare("UPDATE orbit_v2_members SET role='admin' WHERE github_id=43").run();
    assert.equal((await write('43','Submissions',review)).status,200);
    assert.equal((await factory('42').snapshot('Submissions')).state.bindings['42:cf'].status,'approved');
    const profile=factory('42'), own=await profile.snapshot('Submissions',{profileBindingsOnly:true});
    assert.deepEqual(Object.keys(own.state.bindings),['42:cf']);
    assert.equal(own.state.bindings['42:cf'].status,'approved');
    assert.deepEqual(own.state.records,{});
    assert.deepEqual((await factory('44').snapshot('Submissions',{profileBindingsOnly:true})).state.bindings,{});
    await assert.rejects(profile.compareAndWrite('Submissions',own.head,{}));
  });
  await t.test('proof finalization is scoped, atomic, replay-safe and never double-binds an external account',async()=>{
    assert.equal((await write('42','Submissions',{id:id(171),op:'bind',p:{oj:'at',handle:'sameAt'}})).status,200);
    assert.equal((await write('44','Submissions',{id:id(172),op:'bind',p:{oj:'at',handle:'SAMEAT'}})).status,200);
    const one=factory('42'), other=factory('44');
    const load=(s)=>s.snapshot('Submissions',{proofFinalize:true});
    const a=(await load(one)).state.bindings['42:at'];
    const b=(await load(other)).state.bindings['44:at'];
    await assert.rejects(one.approveBindingProof(b));
    assert.equal(await one.approveBindingProof(a),'bound');
    assert.equal(await other.approveBindingProof(b),'retry');
    await load(other);
    assert.equal(await other.approveBindingProof(b),'claimed');
    assert.equal(await other.approveBindingProof(b,true),'requested');
    assert.equal((await load(other)).state.bindings['44:at'].manualRequested,true);
    assert.equal(await other.approveBindingProof(b,true),'requested');
    assert.equal(await one.approveBindingProof(a),'retry');
    const fresh=await load(one);
    assert.equal(fresh.state.bindings['42:at'].verificationSource,'public-profile');
    assert.equal(fresh.state.bindings['44:at'].status,'pending');
    assert.equal(await one.approveBindingProof(a),'bound');
  });
  await t.test('independent encrypted Mail rows, grants and active participants enforced',async()=>{
    const pub=()=>generateKeyPairSync('rsa',{modulusLength:2048}).publicKey.export({format:'der',type:'spki'}).toString('base64');
    assert.equal((await write('42','Mail',{id:id(201),op:'key',p:{pub:pub()}})).status,200);
    assert.equal((await write('43','Mail',{id:id(202),op:'key',p:{pub:pub()}})).status,200);
    const makeSend=n=>({id:id(n),op:'send',p:{thread:'d-42-43',ids:['42','43'],box:{iv:Buffer.alloc(12).toString('base64'),body:Buffer.alloc(32).toString('base64'),wrapped:{42:Buffer.alloc(256).toString('base64'),43:Buffer.alloc(256,1).toString('base64')}}}});
    const send=makeSend(203);assert.equal((await write('42','Mail',send)).status,200);
    const a=factory('42'), b=factory('43'), unrelated=factory('44');
    const s=await a.snapshot('Mail'), r=await b.snapshot('Mail'), x=await unrelated.snapshot('Mail');
    assert.equal(s.head,r.head);assert.deepEqual(Object.keys(x.state.threads),[]);
    assert.deepEqual(await a.readMailLetter(s.head,send.id),{...send.p.box,wrapped:{42:send.p.box.wrapped['42']}});
    await assert.rejects(unrelated.readMailLetter(s.head,send.id));
    assert.equal((await db.prepare("SELECT count(*) AS n FROM orbit_v2_live_files WHERE path LIKE 'mail/users/%'").first()).n,0);
    grants=['42','44'];await assert.rejects(factory('43').snapshot('Mail'));
    grants=['42','43','44'];
    const pending=await prepare('42',makeSend(204),'Mail');
    await db.prepare('UPDATE orbit_v2_members SET active=0 WHERE github_id=43').run();
    assert.equal(await pending.s.compareAndWrite('Mail',pending.snap.head,pending.r.files),false);
    assert.equal((await db.prepare('SELECT id FROM orbit_v2_live_messages WHERE id=?').bind(id(204)).first()),null);
  });
});
