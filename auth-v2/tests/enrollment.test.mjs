import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Miniflare} from 'miniflare';
import {ENROLLMENT_ROUTE,enrollmentEnabled,observeEnrollment,readFreshSiteRoster,serveEnrollment} from '../staging/enrollment.mjs';

const origin='https://fresh.example';
const now=1830000000;
const hash=n=>String(n).repeat(43);
const owner={id:'1',hash:hash(1)};
const member={id:'2',hash:hash(2)};
const admin={id:'4',hash:hash(4)};
const canonical=[
  {id:'1',login:'fixture-owner',role:'owner',links:{cf:'do-not-migrate'}},
  {id:'3',login:'legacy-regular',role:'member',links:{at:'do-not-migrate'}},
  {id:'4',login:'fixture-admin',role:'admin',privateField:'do-not-migrate'},
  {id:'5',login:'not-seeded',role:'owner'},
];
async function start(t){
  const mf=new Miniflare({modules:true, script:'export default { fetch(){return new Response()}}',compatibilityDate:'2025-11-01',d1Databases:['DB']});
  t.after(()=>mf.dispose());
  const db=await mf.getD1Database('DB');
  for(const name of ['0001_auth.sql','0005_enrollment.sql']){
    const sql=await readFile(new URL('../migrations/'+name,import.meta.url),'utf8');
    for(const stmt of sql.replace(/^--.*$/gm,'').trim().split(/;\s*(?=CREATE\b|$)/i).filter(Boolean))await db.prepare(stmt).run();
  }
  async function seed(id,role){
    await db.prepare('INSERT INTO orbit_v2_members VALUES (?,?,1)').bind(id,role).run();
    await db.prepare('INSERT INTO orbit_v2_sessions VALUES (?,?,?,?)').bind(hash(id),id,'member-'+id,now+1000).run();
  }
  await seed(1,'owner');await seed(3,'member');await seed(4,'admin');
  let isCanonical=true;
  const options={enabled:true,db,origin,session:owner,
    authorizeOwner:async id=>isCanonical&&id==='1',now};
  const get=(config={},headers={})=>serveEnrollment(new Request(origin+ENROLLMENT_ROUTE,{headers}),{...options,...config});
  const post=(body,config={},headers={})=>serveEnrollment(new Request(origin+ENROLLMENT_ROUTE,{method:'POST',
    headers:{Origin:origin,'Content-Type':'application/json',...headers},body:typeof body==='string'?body:JSON.stringify(body)}),{...options,...config});
  const list=()=>db.prepare('SELECT github_id,role,active FROM orbit_v2_members ORDER BY github_id').all().then(r=>r.results);
  return {db,get,post,list,options,seed,disableCanonical:()=>{isCanonical=false;}};
}

test('fresh OAuth review gates, verifies current canonical owner and never creates pending sessions',async t=>{
  const f=await start(t);
  assert.equal(enrollmentEnabled({ORBIT_PREVIEW_STORAGE:'d1-durable',ORBIT_OAUTH_ENROLLMENT:'owner-review-v1',DB:f.db}),true);
  assert.equal(enrollmentEnabled({ORBIT_PREVIEW_STORAGE:'d1',ORBIT_OAUTH_ENROLLMENT:'owner-review-v1',DB:f.db}),false);
  assert.equal(await observeEnrollment(f.db,{id:2,login:'first-name'},now),'pending');
  assert.equal(await observeEnrollment(f.db,{id:2,login:'renamed-account'},now+30),'pending');
  assert.equal(await observeEnrollment(f.db,{id:1,login:'fixture-owner'},now),'unavailable');
  assert.equal((await f.list()).find(r=>r.github_id===2),undefined);
  assert.equal((await f.get({enabled:false})).status,404);
  assert.equal((await f.get({session:{...owner,hash:'invalid'}})).status,401);
  assert.equal((await f.get({session:admin})).status,403);
  assert.equal((await f.get({session:member})).status,403);
  assert.equal((await f.get({}, {'Sec-Fetch-Site':'same-site'})).status,403);
  assert.equal((await f.post({id:'2',action:'approve'},{},{Origin:'https://offsite.example'})).status,403);
  assert.equal((await f.post({id:'2',action:'approve',role:'owner'})).status,400);
  assert.equal((await f.post({id:'1',action:'approve'})).status,403);
  const items=await (await f.get()).json();
  assert.deepEqual(items,{items:[{id:'2',login:'renamed-account',state:'pending',requestedAt:now,decidedAt:null}]});
  f.disableCanonical();
  assert.equal((await f.get()).status,403);
  assert.equal((await f.post({id:'2',action:'approve'})).status,403);
  assert.equal((await f.list()).find(r=>r.github_id===2),undefined);
});

test('same numeric identity can become only a member; fresh roster ignores legacy accounts and links',async t=>{
  const f=await start(t);
  assert.deepEqual((await readFreshSiteRoster(f.db,canonical)).members,[
    {id:'1',login:'fixture-owner',role:'owner'},{id:'4',login:'fixture-admin',role:'admin'}
  ]);
  assert.equal(await observeEnrollment(f.db,{id:2,login:'first-name'},now),'pending');
  assert.equal((await f.post({id:'02',action:'approve'})).status,400);
  assert.equal((await f.post({id:'22',action:'approve'})).status,409);
  const approved=await f.post({id:'2',action:'approve'});
  assert.equal(approved.status,200);
  assert.deepEqual(await approved.json(),{id:'2',state:'approved'});
  assert.equal((await f.post({id:'2',action:'approve'})).status,409);
  assert.equal((await f.list()).find(r=>r.github_id===2).role,'member');
  assert.equal(await observeEnrollment(f.db,{id:2,login:'current-name'},now+30),'approved');
  assert.deepEqual((await readFreshSiteRoster(f.db,canonical)).members,[
    {id:'1',login:'fixture-owner',role:'owner'},{id:'2',login:'current-name',role:'member'},{id:'4',login:'fixture-admin',role:'admin'}
  ]);
  assert.deepEqual((await readFreshSiteRoster(f.db,canonical.filter(x=>x.id!=='4'))).members.map(x=>x.id),['1','2']);
  await f.db.prepare('INSERT INTO orbit_v2_sessions VALUES (?,?,?,?)').bind(hash(2),2,'current-name',now+200).run();
  await f.db.prepare('INSERT INTO orbit_v2_sessions VALUES (?,?,?,?)').bind(hash(8),2,'current-name',now+200).run();
  assert.equal((await f.post({id:'2',action:'revoke'})).status,200);
  assert.equal((await f.db.prepare('SELECT count(*) n FROM orbit_v2_sessions WHERE github_id=2').first()).n,0);
  assert.equal((await f.list()).find(r=>r.github_id===2).active,0);
  assert.equal(await observeEnrollment(f.db,{id:2,login:'renamed-after-revoke'},now+40),'revoked');
  assert.equal((await f.post({id:'2',action:'approve'})).status,409);
  assert.deepEqual((await f.db.prepare('SELECT github_id,actor_id,prior_state,state FROM orbit_v2_enrollment_log ORDER BY event_id').all()).results,[
    {github_id:2,actor_id:1,prior_state:'pending',state:'approved'},
    {github_id:2,actor_id:1,prior_state:'approved',state:'revoked'}
  ]);
});

test('pending queue is capped; retries and explicit rejection are stable',async t=>{
  const f=await start(t);
  await f.db.prepare(`WITH RECURSIVE seq(id) AS (SELECT 10 UNION ALL SELECT id+1 FROM seq WHERE id<209)
    INSERT INTO orbit_v2_enrollment(github_id,login,state,requested_at) SELECT id,'fixture-'||id,'pending',? FROM seq`).bind(now).run();
  assert.equal(await observeEnrollment(f.db,{id:400,login:'at-capacity'},now),'unavailable');
  assert.equal(await observeEnrollment(f.db,{id:10,login:'new-name-at-capacity'},now+2),'pending');
  assert.equal((await f.post({id:'10',action:'reject'})).status,200);
  assert.equal(await observeEnrollment(f.db,{id:10,login:'not-requeued'},now+2),'rejected');
  assert.equal(await observeEnrollment(f.db,{id:400,login:'at-capacity'},now),'pending');
  assert.equal((await f.db.prepare("SELECT count(*) n FROM orbit_v2_enrollment WHERE state='pending'").first()).n,200);
});

test('live owner session disappearance during approval prevents the transaction',async t=>{
  const f=await start(t);
  assert.equal(await observeEnrollment(f.db,{id:2,login:'fixture-candidate'},now),'pending');
  let checks=0;
  const authorizeOwner=async()=>{
    if(++checks===2)await f.db.prepare('DELETE FROM orbit_v2_sessions WHERE session_hash=?').bind(owner.hash).run();
    return true;
  };
  assert.equal((await f.post({id:'2',action:'approve'},{authorizeOwner})).status,409);
  assert.equal((await f.list()).find(r=>r.github_id===2),undefined);
});
