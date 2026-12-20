import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {readFile} from 'node:fs/promises';
import {Miniflare} from 'miniflare';
import {applyRequest,request} from '../../lib/core.mjs';
import {createD1DurableStorage} from '../staging/clean-durable.mjs';

const origin='https://fresh-orbit.test';
const cookie=(r,key)=>(r.headers.getSetCookie().find(s=>s.startsWith(key+'='))??'').split(';')[0];
const endpoint='/api/oj/enrollment', manager='/api/oj/member-permissions', managed='/api/oj/managed-mail';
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
  invited:{id:51,login:'invite-first'},
  invited2:{id:52,login:'invite-second'},
  invited3:{id:53,login:'invite-third'},
};
const sha=v=>createHash('sha256').update(v).digest('base64url');

test('owner-authored member permissions enforce live API gates and audit over actual D1',async t=>{
  const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
  let canonicalOwnerRole='owner';
  const challenge=new Map(), upstream=[], atNow=Math.floor(Date.now()/1000);
  const mf=new Miniflare({
    modules:true,
    modulesRoot:fileURLToPath(new URL('../..',import.meta.url)),
    scriptPath:fileURLToPath(new URL('../worker.mjs',import.meta.url)),
    compatibilityDate:'2025-11-01',d1Databases:['DB'],
    bindings:{
      APP_ORIGIN:origin,GITHUB_CLIENT_ID:'fixture-client',GITHUB_CLIENT_SECRET:'fixture-secret',
      ORBIT_GATEWAY:'read-only-v1',ORBIT_PREVIEW_ASSET:'enabled',ORBIT_PREVIEW_STORAGE:'d1-durable',
      ORBIT_OAUTH_ENROLLMENT:'owner-review-v1',ORBIT_MEMBER_PERMISSIONS:'enabled',ORBIT_MANAGED_MAIL:'enabled',ORBIT_MANAGED_MAIL_KEY_VERSION:'1',
      ORBIT_MANAGED_MAIL_KEYS:JSON.stringify({'1':Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64')}),ORBIT_SUBMISSIONS_WRITE:'enabled',ORBIT_MAIL_PREVIEW:'enabled',ORBIT_PREVIEW_MAIL_IDS:'42',ORBIT_LUOGU_PRACTICE_IMPORT:'enabled',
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
      if(u.href==='https://api.github.com/repos/Orbit-Oj/Users/contents/members.json?ref=main')return Response.json({...authority,members:authority.members.map(row=>row.id==='41'?{...row,role:canonicalOwnerRole}:row)});
      if(u.href==='https://api.github.com/repos/Orbit-Oj/Database/contents/index.json?ref=main')return Response.json({items:[]});
      if(u.href==='https://api.github.com/repos/Orbit-Oj/Database/contents/catalog/text/lg-00.json.gz?ref=main')
        return new Response('catalog detail fixture');

      assert.fail('Unexpected upstream path: '+u.pathname);
    }
  });
  t.after(()=>mf.dispose());
  const db=await mf.getD1Database('DB');
  for(const name of ['0001_auth.sql','0002_submissions_limits.sql','0003_isolated_preview.sql','0004_clean_durable.sql','0005_enrollment.sql','0006_cf_practice.sql','0007_luogu_practice.sql','0008_managed_mail.sql','0009_member_permissions.sql']){
    const sql=(await readFile(new URL('../migrations/'+name,import.meta.url),'utf8')).replace(/^--.*$/gm,'');
    // Keep trigger blocks intact, including their internal semicolons.
    for(const stmt of sql.match(/\s*(?:CREATE\s+TRIGGER[\s\S]+?\nEND\s*;|[^;]+;)/gi)??[])await db.prepare(stmt.trim()).run();
  }
  await db.prepare("INSERT INTO orbit_v2_members VALUES (41,'owner',1),(99,'member',1)").run();
  // A pre-existing synthetic lab record must not leak into the durable site's records.
  await db.prepare("UPDATE orbit_v2_preview_data SET state=? WHERE scope='Submissions'")
    .bind('{"records":{"old":{"oj":"orbit","visibility":"group","task":"LAB-MUST-NOT-MIGRATE"}},"done":{},"sync":{}}').run();
  const raw=(p,opts={})=>mf.dispatchFetch(origin+p,{redirect:'manual',...opts});
  async function begin(code,invite=null){
    const r=await raw('/auth/start',invite!==null?{method:'POST',headers:{Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({invite}).toString()}:{});
    assert.equal(r.status,303);
    const auth=new URL(r.headers.get('Location'));
    assert.equal(auth.origin,'https://github.com');
    if(invite!==null)assert.equal(auth.href.includes(invite),false);
    assert.equal(auth.searchParams.get('scope'),'');
    assert.equal(auth.searchParams.get('code_challenge_method'),'S256');
    challenge.set(code,auth.searchParams.get('code_challenge'));
    const state=auth.searchParams.get('state');
    return {path:'/auth/callback?state='+state+'&code='+code,flow:cookie(r,'__Host-orbit_v2_flow')};
  }
  async function login(code,invite=null){
    const {path,flow}=await begin(code,invite);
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

  const defaults={basicAccess:true,questionBank:true,managedMail:true,discussionPost:true,postTickets:true};
  assert.equal((await api(manager)).status,401);
  assert.equal((await raw('/public-index.bin')).status,200);
  assert.equal((await login('first')).where,'/?login_error=awaiting_review');
  const owner=await login('owner');
  assert.equal(owner.where,'/');
  assert.equal((await api(endpoint,owner.sid,{id:'42',action:'approve'})).status,200);
  const ordinary=await login('renamed');
  assert.equal(ordinary.where,'/');
  const profile=await api('/api/oj/profile',ordinary.sid);
  assert.equal(profile.status,200);
  assert.deepEqual(profile.body.capabilities.permissions,defaults);
  assert.equal(profile.body.capabilities.discussionWrite,true);
  const homepage='/api/oj/member-profile';
  assert.equal(profile.body.capabilities.memberProfiles,true);
  assert.equal((await api(homepage)).status,401);
  assert.equal((await api(homepage,ordinary.sid,{actor:'42',op:'bio',bio:'Hello from the member'})).status,200);
  assert.equal((await api(homepage+'?id=42',owner.sid)).body.bio,'Hello from the member');
  assert.equal((await api(homepage,ordinary.sid,{actor:'42',op:'progress',changes:[{kind:'favorites',id:'P1001',enabled:true}]})).status,200);
  assert.deepEqual((await api(homepage+'?id=42',owner.sid)).body.favorites,['P1001']);
  assert.equal((await api(homepage,ordinary.sid,{actor:'42',op:'privacy',visibility:{bio:false,favorites:false,problemStats:false,bindings:false}})).status,200);
  const inspection=(await api(homepage+'?id=42',owner.sid)).body;
  assert.equal(inspection.ownerInspection,true);
  assert.deepEqual(inspection.hiddenFields,['bio','favorites','problemStats','bindings']);
  assert.equal(inspection.bio,'Hello from the member');
  assert.deepEqual((await api(homepage+'?id=42',ordinary.sid)).body,{member:{id:'42',login:'renamed-member',role:'member'}});
  assert.equal((await api(homepage,ordinary.sid)).body.profile.bio,'Hello from the member');

  assert.equal(profile.body.capabilities.memberPermissionsAdmin,undefined);
  assert.equal((await api(manager,ordinary.sid)).status,403);
  const listing=await api(manager,owner.sid);
  assert.equal(listing.status,200);

  canonicalOwnerRole='admin';
  assert.equal((await api('/api/me',owner.sid)).body.role,'admin');
  assert.equal((await api(manager,owner.sid)).status,403);
  assert.equal((await api(manager,owner.sid,{id:'42',revision:0,specialAdmin:true,permissions:defaults})).status,403);
  canonicalOwnerRole='owner';
  const [locked,item]=listing.body.items;
  assert.equal(locked.role,'owner');assert.equal(locked.editable,false);
  assert.equal(item.id,'42');assert.equal(item.specialAdmin,false);assert.equal(item.revision,0);
  assert.deepEqual(item.permissions,defaults);
  function payload(id,revision,specialAdmin,permissions){return {id,revision,specialAdmin,permissions}}
  assert.equal((await api(manager,owner.sid,payload('41',0,true,defaults))).status,403);
  assert.equal((await api(manager,ordinary.sid,payload('42',0,true,defaults))).status,403);
  assert.equal((await api(manager,owner.sid,{...payload('42',0,true,defaults),role:'owner'})).status,400);
  assert.equal((await api('/api/oj/catalog',ordinary.sid)).status,200);
  assert.equal((await api('/api/oj/mail',ordinary.sid)).status,200);
  assert.equal((await api(managed,ordinary.sid)).status,200);
  assert.equal((await api(managed,owner.sid)).status,200);
  // Policy defaults for managed mail never bypass the separate encrypted inbox allowlist.
  assert.equal((await api('/api/oj/mail',owner.sid)).status,403);
  assert.deepEqual((await api(managed,owner.sid)).body.recipients.map(x=>x.id),['42']);
  assert.equal(profile.body.capabilities.managedMail,true);
  const enterpriseSend=await api(managed,owner.sid,{id:crypto.randomUUID(),recipients:['42'],text:'managed private fixture'});
  assert.equal(enterpriseSend.status,200);
  assert.equal((await api(managed+'?thread='+enterpriseSend.body.thread,ordinary.sid)).body.messages[0].text,'managed private fixture');
  const record=request('record',{task:'P1001',language:'C++17',code:'int main(){return 0;}'});
  const archive='/api/oj/archives/'+record.id;
  assert.equal((await api(sub,ordinary.sid,record)).status,200);
  assert.equal((await api(archive,ordinary.sid)).status,200);
  const topic=request('topic',{title:'权限测试',body:'仅测试讨论正文',section:'站务反馈'});
  assert.equal((await api(sub,ordinary.sid,topic)).status,200);
  assert.equal((await api(sub,ordinary.sid,request('lockTopic',{topic:topic.id,locked:true}))).status,403);

  const moderator=await api(manager,owner.sid,payload('42',0,true,defaults));
  assert.equal(moderator.status,200);
  assert.equal(moderator.body.role,'admin');assert.equal(moderator.body.revision,1);
  assert.equal((await api(manager,owner.sid,payload('42',0,false,defaults))).status,409);
  const own=await api('/api/oj/profile',ordinary.sid);
  assert.equal(own.body.me.role,'admin');
  assert.equal(own.body.roster.members.find(x=>x.id==='42').role,'admin');
  assert.equal((await api(manager,ordinary.sid)).status,403);
  assert.equal((await api(endpoint,ordinary.sid)).status,403);
  assert.equal((await api(sub,ordinary.sid,request('lockTopic',{topic:topic.id,locked:true}))).status,200);
  assert.equal((await db.prepare("SELECT role FROM orbit_v2_members WHERE github_id=42").first()).role,'member');

  // Take an authorized storage snapshot and prepare a write, then change policy
  // before the durable commit. The revised D1 head must prevent a stale commit.
  const staleRequest=request('record',{task:'P1003',language:'C++17',code:'int main(){return 1;}'});
  const fixtureStore=createD1DurableStorage({db,memberPolicy:true,
    session:{github_id:42,session_hash:sha(ordinary.sid.split('=')[1]),role:'admin'},
    readRoster:async()=>({members:[{id:'42',login:'renamed-member',role:'admin'}]}),
    mailGrants:async()=>[]});
  const pinned=await fixtureStore.snapshot('Submissions',{request:staleRequest});
  const preparation=await applyRequest({scope:'Submissions',actor:'42',roster:pinned.roster,
    state:pinned.state,req:staleRequest,now:'2026-12-19T13:00:00Z'});

  const restricted={...defaults,managedMail:false,discussionPost:false,postTickets:false};
  const forged=await api(manager,owner.sid,payload('42',1,false,{...restricted,questionBank:false}));
  assert.deepEqual(forged,{status:400,body:{error:'bad_request'}});
  const afterForgery=(await api(manager,owner.sid)).body.items.find(x=>x.id==='42');
  assert.equal(afterForgery.revision,1);
  assert.equal(afterForgery.permissions.questionBank,true);
  assert.equal(afterForgery.permissions.managedMail,true);
  const r=await api(manager,owner.sid,payload('42',1,false,restricted));
  assert.equal(r.status,200);assert.equal(r.body.revision,2);
  assert.equal(await fixtureStore.compareAndWrite('Submissions',pinned.head,preparation.files),false);
  assert.equal((await db.prepare("SELECT count(*) AS n FROM orbit_v2_live_files WHERE scope='Submissions' AND path=?")
    .bind('code/'+staleRequest.id+'.txt').first()).n,0);
  assert.equal(r.body.permissions.questionBank,true);
  assert.equal((await api('/api/oj/profile',ordinary.sid)).body.capabilities.permissions.questionBank,true);
  assert.equal((await api('/api/oj/catalog',ordinary.sid)).status,200);
  const detail=await raw('/api/oj/catalog-file/catalog/text/lg-00.json.gz',{headers:{Cookie:ordinary.sid}});
  assert.equal(detail.status,200);assert.equal(await detail.text(),'catalog detail fixture');
  assert.equal((await api(archive,ordinary.sid)).status,200);
  await assert.rejects(db.prepare('UPDATE orbit_v2_member_permissions SET question_bank=0 WHERE github_id=42').run(),/CHECK constraint/);
  assert.equal((await api('/api/oj/mail',ordinary.sid)).status,403);
  assert.equal((await api(managed,ordinary.sid)).status,403);
  assert.equal((await api(managed+'?thread='+enterpriseSend.body.thread,ordinary.sid)).status,403);
  assert.equal((await api('/api/oj/profile',ordinary.sid)).body.capabilities.managedMail,undefined);
  assert.deepEqual((await api(managed,owner.sid)).body.recipients,[]);
  assert.equal((await api(managed,owner.sid,{id:crypto.randomUUID(),recipients:['42'],text:'must reject'})).status,403);
  assert.equal((await api(managed+'?thread='+enterpriseSend.body.thread,owner.sid)).body.messages[0].text,'managed private fixture');
  assert.equal((await api(managed,owner.sid,{id:crypto.randomUUID(),thread:enterpriseSend.body.thread,text:'also must reject'})).status,403);
  assert.equal((await api(sub,ordinary.sid,request('record',{task:'P1002',language:'C++17',code:'int main(){return 0;}'}))).status,200);
  assert.equal((await api(sub,ordinary.sid,request('topic',{title:'不应公开',body:'不可见',section:'站务反馈'}))).status,403);
  assert.equal((await api('/api/oj/tickets',ordinary.sid)).status,404);
  assert.equal((await raw('/public-index.bin')).status,200);
  assert.equal((await api('/api/oj/profile',ordinary.sid)).body.me.role,'member');
  assert.equal((await api('/api/oj/profile',ordinary.sid)).body.capabilities.discussionWrite,undefined);
  assert.equal((await api('/api/oj/profile',owner.sid)).body.capabilities.memberPermissionsAdmin,true);
  assert.equal((await api('/api/me',owner.sid)).status,200);

  const block=await api(manager,owner.sid,payload('42',2,false,{...restricted,basicAccess:false}));
  assert.equal(block.status,200);
  assert.equal((await api('/api/me',ordinary.sid)).status,401);
  assert.equal((await login('revoked')).where,'/?login_error=access_disabled');
  assert.equal((await api(manager,owner.sid)).body.items.find(x=>x.id==='42').permissions.basicAccess,false);
  assert.equal((await api(manager,owner.sid,payload('42',3,false,defaults))).status,200);
  assert.equal((await api('/api/me',ordinary.sid)).status,401);
  const reconnected=await login('renamed');
  assert.equal(reconnected.where,'/');
  assert.equal((await api(endpoint,owner.sid,{id:'42',action:'revoke'})).status,200);
  assert.equal((await api('/api/me',reconnected.sid)).status,401);
  const audit=(await db.prepare('SELECT revision,actor_id,before_policy,after_policy FROM orbit_v2_member_permission_audit ORDER BY revision').all()).results;
  assert.deepEqual(audit.map(x=>[x.revision,x.actor_id]),[[1,41],[2,41],[3,41],[4,41]]);
  assert.ok(audit.every((row,i)=>i===0||row.before_policy===audit[i-1].after_policy));
  // Additive migration: old OAuth login kept working before invite schema.
  const inviteSql=(await readFile(new URL('../migrations/0012_invite_codes.sql',import.meta.url),'utf8')).replace(/^--.*$/gm,'');
  for(const stmt of inviteSql.match(/\s*(?:CREATE\s+TRIGGER[\s\S]+?\nEND\s*;|[^;]+;)/gi)??[])await db.prepare(stmt.trim()).run();
  const invites='/api/oj/invite-codes',code='fixture-invite-201';
  assert.equal((await api('/api/me')).body.invitesOpen,true);
  assert.equal((await api('/api/oj/profile',owner.sid)).body.capabilities.inviteAdmin,true);
  const created=await api(invites,owner.sid,{actor:'41',op:'create',code,maxUses:1,expiresAt:atNow+3600});
  assert.equal(created.status,201);
  assert.equal((await api(invites)).status,401);
  const first=await login('invited',code);
  assert.equal(first.where,'/');
  assert.ok(first.sid);
  assert.equal((await api('/api/me',first.sid)).body.role,'member');
  assert.equal((await api(invites,first.sid)).status,403);
  assert.equal((await login('invited',code)).where,'/');
  assert.equal((await login('invited2',code)).where,'/?login_error=invite_invalid');
  assert.equal((await login('revoked',code)).where,'/?login_error=invite_invalid');
  const list=await api(invites,owner.sid);
  assert.equal(list.body.items[0].used,1);
  assert.equal(list.body.items[0].status,'exhausted');
  assert.equal(JSON.stringify(list.body).includes(code),false);
  assert.equal((await db.prepare("SELECT count(*) AS n FROM orbit_v2_enrollment WHERE github_id=52").first()).n,0);
  assert.equal((await api(invites,owner.sid,{actor:'41',op:'disable',id:created.body.id})).status,200);
  assert.equal((await login('invited3',code)).where,'/?login_error=invite_invalid');

});
