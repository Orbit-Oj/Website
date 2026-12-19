import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {readFile} from 'node:fs/promises';
import {Miniflare} from 'miniflare';
import {request} from '../../lib/core.mjs';

const origin='https://fresh-orbit.test';
const cookie=(r,key)=>(r.headers.getSetCookie().find(s=>s.startsWith(key+'='))??'').split(';')[0];
const endpoint='/api/oj/enrollment';
const sub='/api/oj/submissions', luogu='/api/oj/luogu-practice', at='/api/oj/atcoder-results';
const authority={
  members:[
    {id:'41',login:'fixture-owner',role:'owner',links:{cf:'legacy-link-must-not-migrate'}},
    {id:'99',login:'legacy-regular',role:'member',links:{at:'legacy-handle-must-not-migrate'}},
  ]
};
const candidates={
  owner:{id:41,login:'fixture-owner'},
  first:{id:42,login:'new-member'},
  renamed:{id:42,login:'renamed-member'},
  lookalike:{id:44,login:'new-member'},
  legacy:{id:99,login:'legacy-regular'},
  revoked:{id:42,login:'renamed-member'},
};
const sha=v=>createHash('sha256').update(v).digest('base64url');

test('fresh durable Orbit Worker: verified identity, explicit owner approval, fresh data, moderator and revocation gates',async t=>{
  const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
  const challenge=new Map(), upstream=[], atNow=Math.floor(Date.now()/1000);
  const mf=new Miniflare({
    modules:true,
    modulesRoot:fileURLToPath(new URL('../..',import.meta.url)),
    scriptPath:fileURLToPath(new URL('../worker.mjs',import.meta.url)),
    compatibilityDate:'2025-11-01',d1Databases:['DB'],
    bindings:{
      APP_ORIGIN:origin,GITHUB_CLIENT_ID:'fixture-client',GITHUB_CLIENT_SECRET:'fixture-secret',
      ORBIT_GATEWAY:'read-only-v1',ORBIT_PREVIEW_ASSET:'enabled',ORBIT_PREVIEW_STORAGE:'d1-durable',
      ORBIT_OAUTH_ENROLLMENT:'owner-review-v1',ORBIT_SUBMISSIONS_WRITE:'enabled',ORBIT_MAIL_PREVIEW:'enabled',ORBIT_LUOGU_PRACTICE_IMPORT:'enabled',
      ORBIT_READ_APP_CLIENT_ID:'FixtureClientID',ORBIT_READ_INSTALLATION_ID:'4321',
      ORBIT_READ_APP_PKCS8_B64:privateKey.export({format:'der',type:'pkcs8'}).toString('base64')
    },
    serviceBindings:{ASSETS:async req=>{
      assert.equal(req.headers.get('Cookie'),null);
      return new Response(new URL(req.url).pathname==='/'?'sign-in page':req.method==='HEAD'?null:'generic app shell');
    }},
    outboundService:async req=>{
      const u=new URL(req.url);
      upstream.push([req.method,u.origin,u.pathname]);
      if(u.href==='https://github.com/login/oauth/access_token'){
        assert.equal(req.method,'POST');
        const p=new URLSearchParams(await req.text()),code=p.get('code');
        assert.ok(Object.hasOwn(candidates,code));
        assert.equal(sha(p.get('code_verifier')),challenge.get(code));
        assert.equal(p.get('redirect_uri'),origin+'/auth/callback');
        return Response.json({access_token:'fixture-identity-'+code,token_type:'bearer',scope:''});
      }
      if(u.href==='https://api.github.com/user'){
        const v=req.headers.get('Authorization')??'';
        assert.ok(v.startsWith('Bearer fixture-identity-'));
        return Response.json(candidates[v.slice('Bearer fixture-identity-'.length)]);
      }
      if(u.pathname==='/app/installations/4321/access_tokens'){
        assert.equal(req.method,'POST');
        const {repositories,permissions}=await req.json();
        assert.ok(repositories.includes('Database')&&repositories.includes('Users'));
        assert.deepEqual(permissions,{contents:'read'});
        return Response.json({token:'fixture-install-token',
          expires_at:new Date(Date.now()+3600e3).toISOString(),
          permissions:{contents:'read',metadata:'read'},repository_selection:'selected',
          repositories:repositories.map(r=>({full_name:'Orbit-Oj/'+r,private:true}))});
      }
      assert.equal(req.method,'GET');
      if(u.origin==='https://kenkoooo.com'&&u.pathname==='/atcoder/atcoder-api/v3/user/submissions'){
        assert.equal(u.searchParams.get('user'),'fixture_at');assert.equal(Number(u.searchParams.get('from_second')),atNow-10);
        assert.equal(req.method,'GET');assert.equal(req.headers.get('Cookie'),null);assert.equal(req.headers.get('Authorization'),null);
        const row={id:123456,epoch_second:atNow,problem_id:'abc350_f',contest_id:'abc350',user_id:'fixture_at',language:'C++ 17',point:550,result:'AC',source:'must not store'};
        return Response.json([row,{...row,id:123457,user_id:'someone_else'},{...row,id:123458,problem_id:'abc350_a'},{...row,id:123459,epoch_second:atNow-30}]);
      }
      if(u.href==='https://www.luogu.com.cn/user/1579929/practice'){
        assert.equal(req.headers.get('Cookie'),null);assert.equal(req.headers.get('Authorization'),null);
        const pic={status:200,data:{user:{uid:1579929,unrelated:'do not import'},passed:[{pid:'P1001',name:'do not import'}],submitted:[{pid:'B2001'}]}};
        return new Response('<script type="application/json" id="lentille-context">'+JSON.stringify(pic)+'</script>',{headers:{'Content-Type':'text/html'}});
      }
      if(u.href==='https://api.github.com/repos/Orbit-Oj/Users/contents/members.json?ref=main')return Response.json(authority);
      if(u.href==='https://api.github.com/repos/Orbit-Oj/Database/contents/index.json?ref=main')return Response.json({items:[]});
      assert.fail('Unexpected upstream path: '+u.pathname);
    }
  });
  t.after(()=>mf.dispose());
  const db=await mf.getD1Database('DB');
  for(const name of ['0001_auth.sql','0002_submissions_limits.sql','0003_isolated_preview.sql','0004_clean_durable.sql','0005_enrollment.sql','0006_cf_practice.sql','0007_luogu_practice.sql']){
    const sql=(await readFile(new URL('../migrations/'+name,import.meta.url),'utf8')).replace(/^--.*$/gm,'');
    // Keep trigger blocks intact, including their internal semicolons.
    for(const stmt of sql.match(/\s*(?:CREATE\s+TRIGGER[\s\S]+?\nEND\s*;|[^;]+;)/gi)??[])await db.prepare(stmt.trim()).run();
  }
  await db.prepare("INSERT INTO orbit_v2_members VALUES (41,'owner',1),(99,'member',1)").run();
  // A pre-existing synthetic lab record must not leak into the durable site's records.
  await db.prepare("UPDATE orbit_v2_preview_data SET state=? WHERE scope='Submissions'")
    .bind('{"records":{"old":{"oj":"orbit","visibility":"group","task":"LAB-MUST-NOT-MIGRATE"}},"done":{},"sync":{}}').run();
  const raw=(p,opts={})=>mf.dispatchFetch(origin+p,{redirect:'manual',...opts});
  async function begin(code){
    const r=await raw('/auth/start');
    assert.equal(r.status,303);
    const auth=new URL(r.headers.get('Location'));
    assert.equal(auth.origin,'https://github.com');
    assert.equal(auth.searchParams.get('scope'),'');
    assert.equal(auth.searchParams.get('code_challenge_method'),'S256');
    challenge.set(code,auth.searchParams.get('code_challenge'));
    const state=auth.searchParams.get('state');
    return {path:'/auth/callback?state='+state+'&code='+code,flow:cookie(r,'__Host-orbit_v2_flow')};
  }
  async function login(code){
    const {path,flow}=await begin(code);
    const r=await raw(path,{headers:{Cookie:flow}});
    assert.equal(r.status,303);
    return {where:r.headers.get('Location'),sid:cookie(r,'__Host-orbit_v2_session')};
  }
  async function api(path,sid='',body){
    const headers=sid?{Cookie:sid}:{};
    if(body){headers.Origin=origin;headers['Content-Type']='application/json'}
    const r=await raw(path,{method:body?'POST':'GET',headers,body:body?JSON.stringify(body):undefined});
    return {status:r.status,body:await r.json()};
  }
  const guest=await api('/api/me');
  assert.equal(guest.status,401);
  assert.equal(guest.body.enrollmentOpen,true);
  const a=await login('first');
  assert.equal(a.where,'/?login_error=awaiting_review');
  assert.ok(!a.sid.split('=')[1]);
  assert.equal((await api('/api/me',a.sid)).status,401);
  assert.equal((await api(endpoint,a.sid)).status,401);
  assert.equal((await db.prepare('SELECT count(*) n FROM orbit_v2_sessions WHERE github_id=42').first()).n,0);
  assert.equal((await login('legacy')).where,'/?login_error=awaiting_review');

  const own=await login('owner');
  assert.equal(own.where,'/');
  assert.match(own.sid,/^__Host-orbit_v2_session=[a-f0-9]{64}$/);
  const ownerInfo=await api('/api/me',own.sid);
  assert.equal(ownerInfo.body.enrollmentAdmin,true);
  assert.equal(ownerInfo.body.cleanData,true);
  assert.equal(ownerInfo.body.mailPreview,undefined);
  assert.equal((await raw('/preview',{headers:{Cookie:own.sid}})).headers.get('Location'),'/app');
  const appReads=upstream.length;
  for(const headers of [{},{Cookie:own.sid}]){
    const shell=await raw('/app',{headers});
    assert.equal(shell.status,200);
    assert.equal(shell.headers.get('Location'),null);
    assert.equal(shell.headers.get('Set-Cookie'),null);
    assert.equal(shell.headers.get('X-Orbit-Public-Shell'),'v1');
    assert.equal(shell.headers.get('Content-Security-Policy'),"frame-ancestors 'none'; base-uri 'none'");
    assert.equal(await shell.text(),'generic app shell');
  }
  assert.equal((await raw('/app',{method:'HEAD'})).status,200);
  assert.equal((await raw('/app',{method:'POST'})).status,405);
  assert.equal(upstream.length,appReads,'generic shell must not contact GitHub');
  assert.equal((await api('/api/oj/profile')).status,401);
  assert.equal((await api('/api/oj/records')).status,401);
  const ownerProfile=await api('/api/oj/profile',own.sid);
  assert.equal(ownerProfile.body.capabilities.enrollmentAdmin,true);
  assert.equal(ownerProfile.body.capabilities.mailPreview,undefined);
  const pending=await api(endpoint,own.sid);
  assert.equal(pending.status,200);
  assert.deepEqual(pending.body.items.map(({id,login,state})=>[id,login,state]).sort(),[
    ['42','new-member','pending'],['99','legacy-regular','pending']
  ]);
  assert.equal((await api(endpoint,own.sid,{id:'42',action:'approve',role:'owner'})).status,400);
  assert.deepEqual(await api(endpoint,own.sid,{id:'42',action:'approve'}),{status:200,body:{id:'42',state:'approved'}});
  assert.equal((await login('lookalike')).where,'/?login_error=awaiting_review');

  const activated=await login('renamed');
  assert.equal(activated.where,'/');
  assert.match(activated.sid,/^__Host-orbit_v2_session=[a-f0-9]{64}$/);
  const memberInfo=await api('/api/me',activated.sid);
  assert.equal(memberInfo.body.login,'renamed-member');
  assert.equal(memberInfo.body.role,'member');
  assert.equal(memberInfo.body.enrollmentAdmin,undefined);
  assert.equal((await api(endpoint,activated.sid)).status,403);
  assert.equal((await api(endpoint,activated.sid,{id:'44',action:'approve'})).status,403);
  assert.equal((await api('/api/oj/mail',activated.sid)).status,403);
  const rosterReads=()=>upstream.filter(([method,,path])=>method==='GET'&&path.endsWith('/members.json')).length;
  const beforeProfile=rosterReads();
  const profile=await api('/api/oj/profile',activated.sid);
  assert.equal(rosterReads()-beforeProfile,1,'profile uses one fresh roster read');
  assert.equal(profile.status,200);
  assert.equal(profile.body.capabilities.submissionsWrite,true);
  assert.equal(profile.body.capabilities.luoguPracticeImport,true);
  assert.equal(profile.body.capabilities.enrollmentAdmin,undefined);
  assert.equal(profile.body.capabilities.mailPreview,undefined);
  assert.deepEqual(profile.body.me,{id:'42',login:'renamed-member',role:'member',links:{}});
  assert.deepEqual(profile.body.roster.members.map(row=>row.id),['41','42']);
  const beforeRecords=rosterReads();
  assert.deepEqual((await api('/api/oj/records',activated.sid)).body.records,{});
  assert.equal(rosterReads()-beforeRecords,1,'records have their own fresh authorization');
  assert.deepEqual((await api('/api/oj/catalog',activated.sid)).body,{items:[]});
  const binding=request('bind',{oj:'cf',handle:'fresh_fixture'});
  assert.equal((await api(sub,activated.sid,binding)).status,200);
  const review=request('review',{ticket:binding.id,accept:true});
  assert.equal((await api(sub,activated.sid,review)).status,403);
  assert.equal((await api(sub,own.sid,review)).status,200);
  assert.equal((await api('/api/oj/profile',activated.sid)).body.me.links.cf,'fresh_fixture');

  const click={id:request('fixture',{}).id};
  assert.equal((await api(luogu,activated.sid,click)).status,403);
  const bindLg=request('bind',{oj:'lg',handle:'1579929'});
  assert.equal((await api(sub,activated.sid,bindLg)).status,200);
  assert.equal((await api(sub,own.sid,request('review',{ticket:bindLg.id,accept:true}))).status,200);
  const imported=await api(luogu,activated.sid,click);
  assert.deepEqual(imported,{status:200,body:{summary:'已导入洛谷练习：通过 1 题，尝试 1 题'}});
  assert.equal((await api(luogu,activated.sid,click)).status,200);
  assert.equal(upstream.filter(([,host])=>host==='https://www.luogu.com.cn').length,1);
  assert.deepEqual((await api('/api/oj/records',activated.sid)).body.practice['42:lg'].passed,['P1001']);
  assert.deepEqual((await api('/api/oj/records',own.sid)).body.practice,{});

  const atClick={id:request('fixture',{}).id,task:'abc350_f',contest:'abc350',since:atNow-10};
  assert.equal((await api(at,activated.sid,atClick)).status,403);
  const ba=request('bind',{oj:'at',handle:'fixture_at'});
  assert.equal((await api(sub,activated.sid,ba)).status,200);
  assert.equal((await api(sub,own.sid,request('review',{ticket:ba.id,accept:true}))).status,200);
  const saved=await api(at,activated.sid,atClick);
  assert.equal(saved.status,200);assert.equal(saved.body.count,1);assert.equal(saved.body.pending,false);
  assert.equal((await api(at,activated.sid,atClick)).status,200);
  assert.equal((await api(at,activated.sid,{...atClick,task:'abc350_a'})).status,409);
  assert.equal(upstream.filter(([,host])=>host==='https://kenkoooo.com').length,1);
  const myRecords=(await api('/api/oj/records',activated.sid)).body.records;
  assert.deepEqual(Object.keys(myRecords),['at-123456']);
  assert.equal(myRecords['at-123456'].score,550);assert.equal(myRecords['at-123456'].result,'AC');
  assert.equal(myRecords['at-123456'].url,'https://atcoder.jp/contests/abc350/submissions/123456');
  assert.equal(myRecords['at-123456'].source,undefined);
  assert.deepEqual((await api('/api/oj/records',own.sid)).body.records,{});
  const second=await login('renamed');
  assert.equal(second.where,'/');
  assert.notEqual(second.sid,activated.sid);
  assert.equal((await api(endpoint,own.sid,{id:'42',action:'revoke'})).status,200);
  assert.equal((await api('/api/me',activated.sid)).status,401);
  assert.equal((await api('/api/me',second.sid)).status,401);
  assert.equal((await api('/api/oj/catalog',activated.sid)).status,401);
  assert.equal((await login('revoked')).where,'/?login_error=enrollment_closed');
  assert.equal((await db.prepare('SELECT count(*) n FROM orbit_v2_sessions WHERE github_id=42').first()).n,0);
  assert.ok(upstream.every(([method,host,path])=>method!=='POST'||host==='https://github.com'||path==='/app/installations/4321/access_tokens'));
  assert.ok(!upstream.some(([, ,p])=>p.startsWith('/repos/Orbit-Oj/Submissions/')||p.startsWith('/repos/Orbit-Oj/Mail/')));
});
