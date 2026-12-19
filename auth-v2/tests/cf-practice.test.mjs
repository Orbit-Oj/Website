import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash,generateKeyPairSync} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {Miniflare} from 'miniflare';
import {fetchCfPractice} from '../staging/cf-practice.mjs';

const origin='https://auth.example', path='/api/oj/submissions', uuid=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const sync=(n,cursor=0)=>({id:uuid(n),op:'sync',p:{oj:'cf',cursor}});
const cfRow=(i,handle='AliceCF',verdict='OK')=>({id:i,contestId:4,problem:{index:'A',contestId:4},author:{members:[{handle}]},programmingLanguage:'GNU C++17',creationTimeSeconds:1730000000,verdict});
const f=(o)=>Response.json(o);
test('provider rejects malformed payloads and never treats unknown AC string as accepted',async()=>{
  const spoof={...cfRow(1),source:'must not be copied'}, bogus={...cfRow(2,'AliceCF','AC')}, party={...cfRow(3),author:{members:[{handle:'AliceCF'},{handle:'BobCF'}]}};
  const rs=await fetchCfPractice('AliceCF',0,async (u,opts)=>{
    assert.equal(u.href,'https://codeforces.com/api/user.status?handle=AliceCF&from=1&count=20');assert.equal(opts.redirect,'manual');assert.equal(opts.credentials,'omit');
    return f({status:'OK',result:[spoof,bogus,party,cfRow(4,'Other'),{...cfRow(5),problem:null},spoof]});
  });
  assert.deepEqual(rs.rows.map(x=>[x.rid,x.result]),[[1,'AC'],[2,'UNKNOWN']]);assert.equal(rs.next,null);
  assert.doesNotMatch(JSON.stringify(rs),/source|must not|Other/);
  await assert.rejects(fetchCfPractice('AliceCF',0,async()=>f({status:'FAILED',comment:'Call limit exceeded'})),e=>e.code==='rate_limited');
  await assert.rejects(fetchCfPractice('AliceCF',0,async()=>new Response('x'.repeat(300000))),e=>e.code==='source_unavailable');
  await assert.rejects(fetchCfPractice('AliceCF',0,async()=>Response.redirect('https://elsewhere.example/',302)),e=>e.code==='source_unavailable');
  const last=await fetchCfPractice('AliceCF',181,async()=>f({status:'OK',result:Array.from({length:20},(_,i)=>cfRow(10+i))}));assert.equal(last.next,null);
});

test('OAuth CF import through actual Worker and fresh D1 namespace; no live upstream',async t=>{
  const roster={members:[{id:'42',login:'alice',role:'owner'},{id:'43',login:'bob',role:'member'},{id:'44',login:'charlie',role:'member',links:{cf:'Legacy'}}]};
  const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
  const repos=['Users','Database','Submissions']; let db, calls=[],cfMode='normal';
  const mf=new Miniflare({modules:true,modulesRoot:fileURLToPath(new URL('../../',import.meta.url)),scriptPath:fileURLToPath(new URL('../worker.mjs',import.meta.url)),compatibilityDate:'2025-11-01',d1Databases:['DB'],bindings:{APP_ORIGIN:origin,GITHUB_CLIENT_ID:'fixture-client',GITHUB_CLIENT_SECRET:'fixture-secret',ORBIT_GATEWAY:'read-only-v1',ORBIT_READ_APP_CLIENT_ID:'FixtureClientID',ORBIT_READ_INSTALLATION_ID:'4321',ORBIT_READ_APP_PKCS8_B64:privateKey.export({format:'der',type:'pkcs8'}).toString('base64'),ORBIT_PREVIEW_ASSET:'enabled',ORBIT_SUBMISSIONS_WRITE:'enabled',ORBIT_CF_PRACTICE_IMPORT:'enabled',ORBIT_PREVIEW_STORAGE:'d1-durable'},outboundService:async req=>{
    const u=new URL(req.url);
    if(u.hostname==='api.github.com'){
      if(u.pathname==='/app/installations/4321/access_tokens')return f({token:'fixture-app-token',expires_at:new Date(Date.now()+3600e3).toISOString(),permissions:{contents:'read',metadata:'read'},repository_selection:'selected',repositories:repos.map(r=>({full_name:'Orbit-Oj/'+r,private:true}))});
      assert.equal(u.pathname,'/repos/Orbit-Oj/Users/contents/members.json');return f(roster);
    }
    assert.equal(u.origin,'https://codeforces.com');assert.equal(u.pathname,'/api/user.status');assert.equal(req.method,'GET');
    assert.equal(req.headers.get('Cookie'),null);assert.equal(req.headers.get('Authorization'),null);
    assert.deepEqual([...u.searchParams.keys()],['handle','from','count']);assert.equal(u.searchParams.get('count'),'20');
    const h=u.searchParams.get('handle'), from=Number(u.searchParams.get('from'));calls.push([h,from]);
    if(cfMode==='redirect')return Response.redirect('https://elsewhere.example/',302);
    if(cfMode==='revoke'){
      await db.batch([db.prepare("UPDATE orbit_v2_live_items SET payload=json_set(payload,'$.status','revoked') WHERE scope='Submissions' AND kind='bindings' AND key='42:cf'"),db.prepare("UPDATE orbit_v2_live_heads SET revision=? WHERE scope='Submissions'").bind('e'.repeat(40))]);
      return f({status:'OK',result:[cfRow(600,h)]});
    }
    if(from===21)return f({status:'OK',result:[cfRow(500,h)]});
    const rows=Array.from({length:20},(_,i)=>({...cfRow(100+i,h,i===1?'WRONG_ANSWER':i===2?'PARTIAL':'OK'),code:'should not persist'}));
    rows[3].author.members[0].handle='OtherAccount';return f({status:'OK',result:rows});
  }});
  t.after(()=>mf.dispose());db=await mf.getD1Database('DB');
  for(const name of ['0001_auth.sql','0002_submissions_limits.sql','0004_clean_durable.sql','0006_cf_practice.sql']){
    const sql=await readFile(new URL('../migrations/'+name,import.meta.url),'utf8');
    for(const stmt of sql.replace(/^--.*$/gm,'').trim().split(/;\s*(?=(?:CREATE|INSERT)\b|$)/i).filter(Boolean))await db.prepare(stmt).run();
  }
  for(const [id,n] of [[42,1],[43,2],[44,3]]){
    await db.prepare("INSERT INTO orbit_v2_members VALUES (?,'member',1)").bind(id).run();
    await db.prepare('INSERT INTO orbit_v2_sessions VALUES (?,?,?,?)').bind(createHash('sha256').update(String(n).repeat(64)).digest('base64url'),id,roster.members[n-1].login,Math.floor(Date.now()/1000)+3600).run();
  }
  for(const [i,id,handle] of [[1,'42','AliceCF'],[2,'43','BobCF']]){
    await db.prepare("INSERT INTO orbit_v2_live_items VALUES ('Submissions','bindings',?,'',?)").bind(id+':cf',JSON.stringify({id:uuid(i),by:id,oj:'cf',handle,status:'approved'})).run();
  }
  const ck=n=>'__Host-orbit_v2_session='+String(n).repeat(64);
  const post=(body,n=1,extra={})=>mf.dispatchFetch(origin+path,{method:'POST',headers:{Cookie:ck(n),Origin:origin,'Content-Type':'application/json',...extra},body:JSON.stringify(body)});
  const get=(p,n=1)=>mf.dispatchFetch(origin+p,{headers:{Cookie:ck(n)}});
  const clearWaits=()=>db.batch([db.prepare('UPDATE orbit_v2_cf_provider_budget SET available_at=0'),db.prepare('UPDATE orbit_v2_cf_actor_budget SET available_at=0'),db.prepare('UPDATE orbit_v2_submissions_limits SET minute=0')]);
  await t.test('reject unauthorized bindings, supplied handles/rows, other OJs and arbitrary page jumps',async()=>{
    assert.equal((await get('/api/me').then(r=>r.json())).cfPracticeImport,true);
    assert.equal((await post(sync(10),0)).status,401);
    assert.equal((await post(sync(10),1,{Origin:'https://other.example'})).status,403);
    assert.equal((await post(sync(10),3)).status,403); // roster legacy link is not approved in OAuth
    assert.equal((await post({id:uuid(10),op:'sync',p:{oj:'cf',handle:'Other',cursor:0,rows:[]}})).status,400);
    assert.equal((await post({id:uuid(10),op:'sync',p:{oj:'at',cursor:0}})).status,400);
    assert.equal((await post(sync(10,21))).status,409);
    assert.deepEqual(calls,[]);
  });
  await t.test('metadata only, idempotent retry, other members cannot see imported rows, aggregate quota',async()=>{
    const first=await post(sync(11));assert.equal(first.status,200);assert.deepEqual(calls,[['AliceCF',1]]);
    assert.equal((await post(sync(11))).status,200);assert.equal(calls.length,1);
    assert.equal((await post(sync(12),2)).status,429);assert.equal(calls.length,1);
    const v=await get('/api/oj/records').then(r=>r.json());assert.equal(Object.keys(v.records).length,19);
    assert.equal(v.records['cf-100'].result,'AC');assert.equal(v.records['cf-101'].result,'WA');assert.equal(v.records['cf-102'].result,'PARTIAL');
    assert.equal(v.records['cf-103'],undefined);assert.equal(v.sync['cf:alicecf'].next,21);
    assert.doesNotMatch(JSON.stringify(v),/should not persist|source/);
    assert.deepEqual((await get('/api/oj/records',2).then(r=>r.json())).records,{});
    assert.equal((await db.prepare("SELECT count(*) AS n FROM orbit_v2_live_files WHERE path LIKE 'code/%'").first()).n,0);
  });
  await t.test('explicit continuation only, provider error not committed, success ends history',async()=>{
    await clearWaits();cfMode='redirect';
    assert.equal((await post(sync(13,21))).status,502);
    assert.equal((await get('/api/oj/records').then(r=>r.json())).sync['cf:alicecf'].next,21);
    await clearWaits();cfMode='normal';
    assert.equal((await post(sync(13,21))).status,200);
    assert.deepEqual(calls.slice(-2),[['AliceCF',21],['AliceCF',21]]);
    const v=await get('/api/oj/records').then(r=>r.json());assert.equal(v.sync['cf:alicecf'].next,null);assert.ok(v.records['cf-500']);
    assert.equal((await post(sync(14,41))).status,409);
  });
  await t.test('binding revocation during request discards the public result; no partial rows',async()=>{
    await clearWaits();cfMode='revoke';
    const r=await post(sync(15));assert.equal(r.status,403);
    assert.equal((await db.prepare("SELECT key FROM orbit_v2_live_items WHERE key='cf-600'").first()),null);
  });
});
