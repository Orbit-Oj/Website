import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash,generateKeyPairSync} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {Miniflare} from 'miniflare';
import worker from '../worker.mjs';
import {MANAGED_MAIL_ROUTE,managedMailConfig,serveManagedMail} from '../staging/managed-mail.mjs';

const origin='https://orbit-managed.example.test';
const id=n=>`c1000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const sha=x=>createHash('sha256').update(x).digest('base64url');
const sessionValue=(actor,copy=0)=>createHash('sha256').update(`fixture-${actor}-${copy}`).digest('hex');
const cookie=(actor,copy=0)=>'__Host-orbit_v2_session='+sessionValue(actor,copy);
const testKeys={1:Buffer.alloc(32,8).toString('base64'),2:Buffer.alloc(32,9).toString('base64')};
const enabled={
  ORBIT_MANAGED_MAIL:'enabled',ORBIT_MANAGED_MAIL_KEYS:JSON.stringify({1:testKeys[1]}),ORBIT_MANAGED_MAIL_KEY_VERSION:'1'
};
const shared={APP_ORIGIN:origin,ORBIT_GATEWAY:'read-only-v1',ORBIT_PREVIEW_ASSET:'enabled',ORBIT_PREVIEW_STORAGE:'d1-durable',
  ORBIT_OAUTH_ENROLLMENT:'owner-review-v1',ORBIT_MAIL_PREVIEW:'enabled',ORBIT_PREVIEW_MAIL_IDS:'41,42,43,45'};
const names={41:'owner',42:'alice',43:'bob',44:'nogrant',45:'pending'};
const people=Object.entries(names).map(([id,login])=>({id,login,role:id==='41'?'owner':'member'}));
const getReq=(query='')=>new Request(origin+MANAGED_MAIL_ROUTE+query);

test('managed mail disabled, invalid configuration and missing keys fail closed',async()=>{
  for(const settings of [{},{...enabled,ORBIT_MANAGED_MAIL_KEYS:'{}'},{...enabled,ORBIT_MANAGED_MAIL_KEY_VERSION:'2'},
    {...enabled,ORBIT_MANAGED_MAIL_KEYS:JSON.stringify({1:testKeys[1],2:testKeys[1]})}]){
    const res=await worker.fetch(getReq(),{...shared,...settings,DB:{prepare(){assert.fail('disabled mail read D1');}}});
    assert.equal(res.status,404);
    assert.match(res.headers.get('Cache-Control'),/no-store/);
    assert.deepEqual(await res.json(),{error:'not_found'});
    assert.equal(managedMailConfig(settings),null);
  }
  assert.ok(managedMailConfig(enabled));
});

test('managed mail on real Worker and D1',async t=>{
  const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
  const mf=new Miniflare({
    modules:true, modulesRoot:fileURLToPath(new URL('../..',import.meta.url)),
    scriptPath:fileURLToPath(new URL('../worker.mjs',import.meta.url)), compatibilityDate:'2025-11-01',
    d1Databases:['DB'],bindings:{...shared,...enabled,ORBIT_SUBMISSIONS_WRITE:'enabled',
      ORBIT_READ_APP_CLIENT_ID:'FixtureClientID',ORBIT_READ_INSTALLATION_ID:'4321',
      ORBIT_READ_APP_PKCS8_B64:privateKey.export({format:'der',type:'pkcs8'}).toString('base64')},
    outboundService:async req=>{
      const u=new URL(req.url);
      if(u.pathname==='/app/installations/4321/access_tokens')return Response.json({token:'fixture-app-token',
        expires_at:new Date(Date.now()+3600e3).toISOString(),permissions:{contents:'read',metadata:'read'},repository_selection:'selected',
        repositories:['Users','Database','Submissions'].map(r=>({full_name:'Orbit-Oj/'+r,private:true}))});
      if(u.href==='https://api.github.com/repos/Orbit-Oj/Users/contents/members.json?ref=main')return Response.json({members:[people[0]]});
      assert.fail('Unexpected outbound request');
    }
  });
  t.after(()=>mf.dispose());
  const db=await mf.getD1Database('DB');
  const migrations=['0001_auth.sql','0003_isolated_preview.sql','0004_clean_durable.sql','0005_enrollment.sql','0008_managed_mail.sql'];
  for(const migration of migrations){
    const schema=(await readFile(new URL('../migrations/'+migration,import.meta.url),'utf8')).replace(/^--.*$/gm,'');
    for(const stmt of schema.match(/\s*(?:CREATE\s+TRIGGER[\s\S]+?\nEND\s*;|[^;]+;)/gi)??[])await db.prepare(stmt.trim()).run();
  }
  await db.prepare(`INSERT INTO orbit_v2_members VALUES (41,'owner',1),(42,'member',1),(43,'member',1),(44,'member',1),(45,'member',1)`).run();
  await db.prepare(`INSERT INTO orbit_v2_enrollment VALUES (42,'alice','approved',1,2,41),(43,'bob','approved',1,2,41),(44,'nogrant','approved',1,2,41),(45,'pending','pending',1,NULL,NULL)`).run();
  const addSession=(n,copy=0)=>db.prepare('INSERT INTO orbit_v2_sessions VALUES (?,?,?,unixepoch()+3600)').bind(sha(sessionValue(n,copy)),n,names[n]).run();
  for(const n of [41,42,43,44,45])await addSession(n);
  const old=()=>db.batch([
    db.prepare("SELECT * FROM orbit_v2_live_heads WHERE scope='Mail'"),
    db.prepare("SELECT * FROM orbit_v2_live_items WHERE scope='Mail'"),
    db.prepare("SELECT * FROM orbit_v2_preview_data WHERE scope='Mail'")
  ]).then(x=>x.map(y=>y.results));
  const oldBefore=await old();
  const api=async(n,path='',body,overrides={},copy=0)=>{
    const headers={...(n?{Cookie:cookie(n,copy)}:{}),...(body===undefined?{}:{Origin:origin,'Content-Type':'application/json'}),...overrides};
    const r=await mf.dispatchFetch(origin+(path.startsWith('/')?path:MANAGED_MAIL_ROUTE+path),{headers,method:body===undefined?'GET':'POST',
      ...(body===undefined?{}:{body:JSON.stringify(body)})});
    assert.match(r.headers.get('Cache-Control'),/no-store/);
    return {status:r.status,body:await r.json(),headers:r.headers};
  };

  assert.equal((await api(null)).status,401);
  assert.equal((await api(44)).status,200);
  assert.equal((await api(44,'/api/oj/mail')).status,403);
  assert.equal((await api(45)).status,403);
  assert.equal((await api(42,'',{}, {Origin:'https://outside.test'})).status,403);
  assert.equal((await api(42,'',{}, {'Content-Type':'text/plain'})).status,415);
  assert.equal((await api(42,'?thread='+id(1)+'&before=nonsense')).status,400);
  assert.equal((await api(42,'',{id:id(2),recipients:['42'],text:'self'})).status,400);
  assert.equal((await api(42,'',{id:id(2),recipients:['45'],text:'pending'})).status,403);
  assert.equal((await api(42,'',{id:id(2),recipients:['43'],text:'🌕'.repeat(1025)})).status,400);
  assert.equal((await api(42,'/api/oj/profile')).body.capabilities.managedMail,true);
  const noManualGrant=await api(44,'/api/oj/profile');
  assert.equal(noManualGrant.body.capabilities.managedMail,true);
  assert.equal(noManualGrant.body.capabilities.mailPreview,undefined);
  assert.equal((await api(44,'/api/me')).body.managedMail,true);
  assert.equal((await api(45,'/api/oj/profile')).status,403);
  assert.deepEqual((await api(42)).body,{threads:[],recipients:[{id:'41',login:'owner'},{id:'43',login:'bob'},{id:'44',login:'nogrant'}]});

  const text='原文不得入库 private fixture';
  const first={id:id(1),recipients:['43'],text};
  const send=()=>api(42,'',first);
  const concurrent=await Promise.all([send(),send()]);
  for(const r of concurrent)assert.deepEqual([r.status,r.body],[200,{id:id(1),thread:id(1)}]);
  assert.equal((await api(42,'',{...first,text:'not the same body'})).status,409);
  assert.equal((await api(41,'?thread='+id(1))).status,404);
  assert.equal((await api(41,'',{id:id(3),thread:id(1),text:'owner cannot inject'})).status,404);
  assert.deepEqual((await api(41)).body.threads,[]);
  const protectedText=await db.prepare('SELECT * FROM orbit_v2_managed_mail_messages').all();
  assert.equal(protectedText.results.length,1);
  assert.equal(JSON.stringify(protectedText).includes(text),false);
  assert.equal(protectedText.results[0].key_version,'1');
  assert.match(protectedText.results[0].iv,/^[A-Za-z0-9+/]{16}$/);
  assert.notEqual(protectedText.results[0].ciphertext,text);

  await db.prepare('DELETE FROM orbit_v2_sessions WHERE session_hash=?').bind(sha(sessionValue(42))).run();
  assert.equal((await api(42,'?thread='+id(1))).status,401);
  await addSession(42,1);
  assert.equal((await api(42,'?thread='+id(1),undefined,{},1)).body.messages[0].text,text);
  const reply=await api(43,'',{id:id(4),thread:id(1),text:'收到'});
  assert.deepEqual(reply.body,{id:id(4),thread:id(1)});
  const fetched=(await api(43,'?thread='+id(1))).body;
  assert.deepEqual(fetched.thread.participantIds,['42','43']);
  assert.match(fetched.thread.updatedAt,/^\d{4}-\d{2}-\d{2}T/);
  assert.deepEqual(fetched.messages.map(x=>[x.id,x.by,x.text]),[[id(1),'42',text],[id(4),'43','收到']]);
  assert.equal(fetched.nextBefore,null);
  const cursor=await db.prepare('SELECT seq FROM orbit_v2_managed_mail_messages WHERE id=?').bind(id(4)).first();
  assert.deepEqual((await api(43,`?thread=${id(1)}&before=${cursor.seq}`)).body.messages.map(m=>m.id),[id(1)]);
  const stored=await db.prepare('SELECT ciphertext FROM orbit_v2_managed_mail_messages WHERE id=?').bind(id(1)).first();
  await db.prepare('UPDATE orbit_v2_managed_mail_messages SET ciphertext=? WHERE id=?')
    .bind((stored.ciphertext[0]==='A'?'B':'A')+stored.ciphertext.slice(1),id(1)).run();
  assert.deepEqual((await api(43,'?thread='+id(1))).body,{error:'unavailable'});
  await db.prepare('UPDATE orbit_v2_managed_mail_messages SET ciphertext=? WHERE id=?').bind(stored.ciphertext,id(1)).run();

  assert.deepEqual((await api(44,'',{id:id(23),recipients:['42'],text:'New mail without legacy grant'})).body,{id:id(23),thread:id(23)});
  assert.equal((await api(42,'?thread='+id(23),undefined,{},1)).body.messages[0].text,'New mail without legacy grant');
  assert.equal((await api(43,'?thread='+id(23))).status,404);
  assert.equal((await api(44,'/api/oj/mail')).status,403);
  const config=managedMailConfig({...enabled,ORBIT_MANAGED_MAIL_KEYS:JSON.stringify(testKeys),ORBIT_MANAGED_MAIL_KEY_VERSION:'2'});
  const args={config,db,origin,session:{github_id:43,session_hash:sha(sessionValue(43))},readRoster:async()=>({members:people})};
  const rotated=await serveManagedMail(new Request(origin+MANAGED_MAIL_ROUTE,{method:'POST',
    headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({id:id(5),thread:id(1),text:'rotate'})}),args);
  assert.equal(rotated.status,200);
  assert.equal((await (await serveManagedMail(getReq('?thread='+id(1)),args)).json()).messages[2].text,'rotate');
  assert.equal((await db.prepare('SELECT key_version FROM orbit_v2_managed_mail_messages WHERE id=?').bind(id(5)).first()).key_version,'2');

  for(let n=6;n<12;n++)assert.equal((await api(43,'',{id:id(n),thread:id(1),text:'quota'})).status,200);
  assert.equal((await api(43,'',{id:id(12),thread:id(1),text:'quota'})).status,429);
  assert.equal((await api(43,'',{id:id(4),thread:id(1),text:'收到'})).status,200,'idempotent retry uses no quota after saturation');
  await db.prepare("UPDATE orbit_v2_enrollment SET state='revoked',decided_at=3,decided_by=41 WHERE github_id=43").run();
  assert.equal((await api(43,'?thread='+id(1))).status,401);
  assert.equal((await api(42,'',{id:id(14),thread:id(1),text:'revoked'}, {},1)).status,403);
  assert.deepEqual(await old(),oldBefore,'old encrypted mailbox namespaces untouched');
});
