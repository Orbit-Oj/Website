import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash,generateKeyPairSync} from 'node:crypto';
import {readFile,mkdtemp,mkdir,copyFile,writeFile,rm,readdir} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {Miniflare} from 'miniflare';

// Run the actual Worker and route, with an isolated D1 and a synthetic atomic branch adapter.
const origin='https://auth.example', path='/api/oj/submissions';
const cookies=id=>'__Host-orbit_v2_session='+String(id).repeat(64);
const uuid=i=>`00000000-0000-4000-8000-${String(i).padStart(12,'0')}`;
const envelope=(i,op,p)=>({id:uuid(i),op,p});
const readAppRepos=['Users','Database','Submissions'];
const fakeRoster={members:[{id:'42',login:'alice',role:'owner'},{id:'43',login:'bob',role:'admin'},{id:'44',login:'carol',role:'owner'}]};
const fixtureStorage=`
  const roster={members:[{id:'42',login:'alice',role:'owner'},{id:'43',login:'bob',role:'admin'},{id:'44',login:'carol',role:'member'}]};
  let state={records:{},done:{},sync:{}}, head=0;
  export const previewBackendReady=()=>true;
  export const configuredMailIds=()=>[];
  export function createPreviewWriteStorage(){return {
    async snapshot(scope) {if(scope!=='Submissions')throw Error('bad scope');return {head:String(head),state:structuredClone(state),roster:structuredClone(roster)};},
    async compareAndWrite(scope,prior,files) {if(scope!=='Submissions')throw Error('bad scope');if(prior!==String(head))return false;
      if(!Object.keys(files).some(x=>/^audit\\//.test(x)))throw Error('no audit');state=JSON.parse(files['data/state.json']);head++;return true;}
  };}`;

test('OAuth preview archive and binding lifecycle, real Worker entry point', async t=>{
  const tmp=await mkdtemp(join(tmpdir(),'orbit-submissions-test-'));
  const staged=(await readdir(new URL('../staging/',import.meta.url))).filter(x=>x.endsWith('.mjs')).map(x=>'auth-v2/staging/'+x);
  const shared=(await readdir(new URL('../../lib/',import.meta.url))).filter(x=>x.endsWith('.mjs')).map(x=>'lib/'+x);
  const sources=['auth-v2/worker.mjs','auth-v2/gateway.mjs',...staged,...shared];
  for(const path of sources){await mkdir(dirname(join(tmp,path)),{recursive:true});await copyFile(new URL('../../'+path,import.meta.url),join(tmp,path));}
  await writeFile(join(tmp,'auth-v2/staging/preview-storage.mjs'),fixtureStorage);
  const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
  const mf=new Miniflare({modules:true,modulesRoot:tmp,scriptPath:join(tmp,'auth-v2/worker.mjs'),compatibilityDate:'2025-11-01',d1Databases:['DB'],bindings:{APP_ORIGIN:origin,GITHUB_CLIENT_ID:'fixture-client',GITHUB_CLIENT_SECRET:'fixture-secret',ORBIT_GATEWAY:'read-only-v1',ORBIT_READ_APP_CLIENT_ID:'FixtureClientID',ORBIT_READ_INSTALLATION_ID:'4321',ORBIT_READ_APP_PKCS8_B64:privateKey.export({format:'der',type:'pkcs8'}).toString('base64'),ORBIT_PREVIEW_ASSET:'enabled',ORBIT_SUBMISSIONS_WRITE:'enabled'},outboundService:async req=>{
    const u=new URL(req.url);assert.equal(u.origin,'https://api.github.com');
    if(u.pathname==='/app/installations/4321/access_tokens')return Response.json({token:'fixture-app-token',expires_at:new Date(Date.now()+3600e3).toISOString(),permissions:{contents:'read',metadata:'read'},repository_selection:'selected',repositories:readAppRepos.map(r=>({full_name:'Orbit-Oj/'+r,private:true}))});
    assert.equal(u.pathname,'/repos/Orbit-Oj/Users/contents/members.json'); // main Submissions must never be read for preview operations
    return Response.json(fakeRoster);
  }});
  t.after(async()=>{await mf.dispose();await rm(tmp,{recursive:true,force:true});});
  const db=await mf.getD1Database('DB');
  for(const f of ['0001_auth.sql','0002_submissions_limits.sql']){
    const sql=await readFile(new URL('../migrations/'+f,import.meta.url),'utf8');
    for(const s of sql.replace(/^--.*$/gm,'').trim().split(/;\s*(?=CREATE\b|$)/i).filter(Boolean)) await db.prepare(s).run();
  }
  for(const [id,role,login,s] of [[42,'member','alice',1],[43,'admin','bob',2],[44,'owner','carol',3]]){
    await db.prepare('INSERT INTO orbit_v2_members VALUES (?,?,1)').bind(id,role).run();
    await db.prepare('INSERT INTO orbit_v2_sessions VALUES (?,?,?,?)').bind(createHash('sha256').update(String(s).repeat(64)).digest('base64url'),id,login,Math.floor(Date.now()/1000)+3600).run();
  }
  const call=(p,o={})=>mf.dispatchFetch(origin+p,{redirect:'manual',...o});
  const post=(body,s=1,o={})=>call(path,{method:'POST',body:JSON.stringify(body),headers:{Cookie:cookies(s),Origin:origin,'Content-Type':'application/json',...o}});
  const get=(p,s=1)=>call(p,{headers:{Cookie:cookies(s)}});
  const source='int main(){return 0;}';
  const req=envelope(1,'record',{task:'P1001',language:'C++17',code:source});
  await t.test('reject invalid origin, source exposure, guest, unknown write and oversized request',async()=>{
    assert.equal((await post(req,0)).status,401);
    assert.equal((await post(req,1,{Origin:'https://other.example'})).status,403);
    assert.equal((await post(req,1,{'Sec-Fetch-Site':'cross-site'})).status,403);
    assert.equal((await post(req,1,{'Content-Type':'text/plain'})).status,415);
    assert.equal((await post({...req,actor:'43'})).status,400);
    assert.equal((await post(envelope(4,'edit',{}))).status,400);
    assert.equal((await post(envelope(4,'record',{code:'a'.repeat(49*1024)}))).status,413);
    assert.equal((await get(path)).status,405);
    assert.equal((await get('/api/oj/archive/orbit-'+uuid(1))).status,404);
  });
  await t.test('archive, retry ID, request mismatch, read same snapshot without source',async()=>{
    assert.equal((await get('/api/me')).status,200);
    assert.equal((await (await get('/api/me')).json()).submissionsWrite,true);
    assert.deepEqual(await (await post(req)).json(),{summary:'已归档，未发往原站评测'});
    assert.deepEqual(await (await post(req)).json(),{summary:'已归档，未发往原站评测'});
    assert.equal((await post({...req,p:{...req.p,code:'int main(){}'}})).status,422);
    const r=await get('/api/oj/records');assert.equal(r.status,200);const payload=await r.json();
    const entries=Object.values(payload.records);assert.equal(entries.length,1);
    assert.equal(entries[0].by,'42');assert.equal(entries[0].task,'P1001');
    assert.equal(entries[0].source,undefined);assert.ok(!JSON.stringify(payload).includes(source));
  });
  await t.test('ordinary member requests binding, scoped reviewer approves, role cap blocks another reviewer',async()=>{
    const bind=envelope(2,'bind',{oj:'cf',handle:'AliceCF'});
    const review=envelope(3,'review',{ticket:bind.id,accept:true});
    assert.equal((await post(bind)).status,200);
    assert.equal((await post(review,1)).status,403);
    assert.equal((await post(review,3)).status,422);
    const awaiting=await (await get('/api/oj/records',2)).json();assert.equal(awaiting.bindings['42:cf'].status,'pending');
    assert.equal((await post(review,2)).status,200);
    assert.equal((await (await get('/api/oj/profile')).json()).me.links.cf,'AliceCF');
    assert.equal((await post(envelope(4,'unlink',{oj:'cf',ticket:bind.id}))).status,200);
    assert.equal((await (await get('/api/oj/profile')).json()).me.links.cf,undefined);
  });
  await t.test('quota denial and D1 revocation take effect without touching preview state',async()=>{
    const n=Math.floor(Date.now()/1000);
    await db.prepare('UPDATE orbit_v2_submissions_limits SET day=?, day_uses=100 WHERE github_id=42').bind(Math.floor(n/86400)).run();
    const r=await post(envelope(5,'bind',{oj:'cf',handle:'blocked'}));assert.equal(r.status,429);assert.ok(+r.headers.get('Retry-After')>0);
    await db.prepare('UPDATE orbit_v2_members SET active=0 WHERE github_id=42').run();
    assert.equal((await post(req)).status,401);
  });
});
