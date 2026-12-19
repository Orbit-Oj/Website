import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash,generateKeyPairSync,verify} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {readFile} from 'node:fs/promises';
import {Miniflare} from 'miniflare';

const origin='https://auth.example', root='https://api.github.com', repo='/repos/Orbit-Oj/';
const scope=['Users','Database','Submissions'], clientID='Iv123FixtureReadOnlyApp';
const hash=s=>createHash('sha256').update(s).digest('base64url');
const cookie='__Host-orbit_v2_session='+'a'.repeat(64);
const {publicKey,privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
const sql=await readFile(new URL('../migrations/0001_auth.sql',import.meta.url),'utf8');
const binary=new Uint8Array([0x1f,0x8b,8,0]);

test('Staging gateway via real Worker and D1, fake upstream only', async t=>{
  const fixtures={roster:{members:[{id:'42',login:'alice-canonical',role:'owner',links:{lg:'123'},oauthGhost:'not exported'},{id:'43',login:'bob',role:'member',links:{cf:'other'}}]},state:{
    bindings:{'42:cf':{by:'42',oj:'cf',handle:'Alice',status:'approved'},'43:cf':{by:'43',oj:'cf',handle:'other',status:'pending'},'42:ybt':{by:'42',oj:'ybt',handle:'Uid567',status:'approved'}},
    records:{one:{oj:'cf',handle:'ALICE',source:'code/external.txt',code:'never return'},other:{oj:'cf',handle:'other'},hidden:{oj:'orbit',visibility:'private',handle:'bob'},archive:{oj:'orbit',visibility:'group',source:'code/archive.txt',note:'not returned'},unknown:{oj:'at',task:'ABC301'},
    },done:{secret:{actor:'43',summary:'never return'}},practice:{'42:lg':{handle:'123',passed:['P1001']},'43:lg':{handle:'321',passed:['P1002']}},
    topics:{public:{title:'Discussion',replies:[{id:'one',body:'reply',internal:'never return'}]}},mail:{secret:'never return'},
  },permissions:{contents:'read',metadata:'read'}};
  const requests=[]; let errors=[];
  const appToken='ghs_'+('x'.repeat(180)+'.').repeat(2)+'opaque-fixture';
  const mf=new Miniflare({modules:true,modulesRoot:fileURLToPath(new URL('../..',import.meta.url)),scriptPath:fileURLToPath(new URL('../worker.mjs',import.meta.url)),compatibilityDate:'2025-11-01',d1Databases:['DB'],bindings:{APP_ORIGIN:origin,GITHUB_CLIENT_ID:'fixture-client',GITHUB_CLIENT_SECRET:'fixture-secret',ORBIT_GATEWAY:'read-only-v1',ORBIT_READ_APP_CLIENT_ID:clientID,ORBIT_READ_INSTALLATION_ID:'4321',ORBIT_READ_APP_PKCS8_B64:privateKey.export({format:'der',type:'pkcs8'}).toString('base64')},outboundService:async req=>{
    const u=new URL(req.url); requests.push([req.method,u.pathname,u.search]);
    if(u.href==='https://github.com/login/oauth/access_token') {
      const body=new URLSearchParams(await req.text());assert.equal(body.get('client_secret'),'fixture-secret');
      return Response.json({access_token:'fixture-identity-'+body.get('code'),scope:'',token_type:'bearer'});
    }
    assert.equal(u.origin,root);
    if(u.pathname==='/user') {
      return Response.json({id:req.headers.get('Authorization')==='Bearer fixture-identity-allowed'?42:99,login:'alice'});
    }
    if(u.pathname==='/app/installations/4321/access_tokens') {
      assert.equal(req.method,'POST');
      const a=req.headers.get('Authorization');assert.ok(a.startsWith('Bearer '));
      const [alg,claims,sig]=a.slice(7).split('.');const from=s=>JSON.parse(Buffer.from(s,'base64url').toString('utf8'));
      assert.deepEqual(from(alg),{alg:'RS256',typ:'JWT'});const c=from(claims),now=Math.floor(Date.now()/1000);
      assert.equal(c.iss,clientID);assert.ok(c.iat<=now-58&&c.iat>=now-65&&c.exp<=now+302&&c.exp>=now+295);
      assert.ok(verify('RSA-SHA256',Buffer.from(alg+'.'+claims),publicKey,Buffer.from(sig,'base64url')));
      assert.deepEqual(await req.json(),{repositories:scope,permissions:{contents:'read'}});
      return Response.json({token:appToken,expires_at:new Date(Date.now()+3600*1000).toISOString(),permissions:fixtures.permissions,repository_selection:'selected',repositories:scope.map(r=>({full_name:'Orbit-Oj/'+r,private:true}))});
    }
    assert.equal(req.headers.get('Authorization'),'Bearer '+appToken);assert.equal(req.headers.get('Cookie'),null);
    assert.equal(req.method,'GET');assert.equal(u.search,'?ref=main');
    if(u.pathname===repo+'Users/contents/members.json') return errors.includes('roster-redirect')?Response.redirect('https://elsewhere.example/',302):Response.json(fixtures.roster);
    if(u.pathname===repo+'Submissions/contents/data/state.json')return Response.json(fixtures.state);
    if(u.pathname===repo+'Database/contents/index.json')return Response.json({items:[],version:2,parts:[],count:0});
    if(u.pathname===repo+'Database/contents/catalog/at-3.json.gz')return new Response(binary,{headers:{'Content-Type':'text/html','Set-Cookie':'should-not-leak=1'}});
    return new Response(null,{status:404});
  }});
  t.after(()=>mf.dispose());
  const db=await mf.getD1Database('DB');
  for(const s of sql.replace(/^--.*$/gm,'').trim().split(/;\s*(?=CREATE\b|$)/i).filter(Boolean)) await db.prepare(s).run();
  await db.prepare("INSERT INTO orbit_v2_members VALUES (42,'member',1)").run();
  await db.prepare("INSERT INTO orbit_v2_sessions VALUES (?,?,?,?)").bind(hash('a'.repeat(64)),42,'alice',Math.floor(Date.now()/1000)+3600).run();
  const call=(p,o={})=>mf.dispatchFetch(origin+p,{redirect:'manual',...o,headers:{Cookie:cookie,...o.headers}});
  await t.test('guest, foreign origin/context, wrong method and unknown path never contact GitHub',async()=>{
    assert.equal((await call('/api/oj/profile',{headers:{Cookie:''}})).status,401);
    assert.equal((await call('/api/oj/catalog',{headers:{'Sec-Fetch-Site':'cross-site'}})).status,403);
    assert.equal((await call('/api/oj/catalog',{method:'POST'})).status,405);
    assert.equal((await call('/api/oj/catalog?ref=other')).status,404);
    assert.equal((await call('/api/oj/catalog-file/members.json')).status,404);
    assert.equal((await call('/api/oj/catalog-file/code/example.txt')).status,404);
    assert.equal((await call('/api/oj/mail')).status,404);
    assert.equal((await mf.dispatchFetch('https://not-our-site.example/api/oj/catalog')).status,403);
    assert.equal(requests.length,0);
  });
  await t.test('least-privilege scope verified, invalid permission does not read',async()=>{
    fixtures.permissions={contents:'read',metadata:'read',issues:'write'};
    assert.equal((await call('/api/oj/catalog')).status,503);
    assert.deepEqual(requests,[['POST','/app/installations/4321/access_tokens','']]);
    fixtures.permissions={contents:'read',metadata:'read'};
  });
  await t.test('effective role cannot escalate and profile minimizes other users',async()=>{
    assert.deepEqual(await (await call('/api/me')).json(),{login:'alice',role:'member'});
    const r=await call('/api/oj/profile');assert.equal(r.status,200);assert.equal(r.headers.get('Access-Control-Allow-Origin'),null);
    assert.deepEqual(await r.json(),{me:{id:'42',login:'alice',role:'member',links:{cf:'Alice',lg:'123'}},roster:{members:[{id:'42',login:'alice-canonical',role:'member'}]}});
  });
  await t.test('catalog only forwards reviewed paths, overrides upstream headers',async()=>{
    assert.deepEqual(await (await call('/api/oj/catalog')).json(),{items:[],version:2,parts:[],count:0});
    const r=await call('/api/oj/catalog-file/catalog/at-3.json.gz');assert.equal(r.status,200);
    assert.equal(r.headers.get('cache-control'),'private, no-store');assert.equal(r.headers.get('content-type'),'application/octet-stream');assert.equal(r.headers.get('set-cookie'),null);
    assert.deepEqual(new Uint8Array(await r.arrayBuffer()),binary);
  });
  await t.test('group archive and own result metadata only, no source/mail/receipts',async()=>{
    const r=await call('/api/oj/records');assert.equal(r.status,200);const v=await r.json();
    assert.deepEqual(Object.keys(v.records),['one','archive']);assert.deepEqual(Object.keys(v.bindings),['42:cf','42:ybt']);assert.deepEqual(Object.keys(v.practice),['42:lg']);
    assert.deepEqual(v.done,{});assert.match(v.topics.public.replies[0].body,/reply/);
    assert.doesNotMatch(JSON.stringify(v),/never return|code\/|secret|not returned/);
  });
  await t.test('current canonical revoke fails closed; no redirect is followed',async()=>{
    const roster=fixtures.roster;fixtures.roster={members:[roster.members[1]]};
    const n=requests.length;assert.equal((await call('/api/oj/catalog')).status,403);assert.equal((await call('/api/me')).status,401);
    assert.ok(requests.slice(n).every(([,p])=>!p.includes('Database')));
    fixtures.roster=roster;errors.push('roster-redirect');assert.equal((await call('/api/oj/catalog')).status,503);errors=[];
    await db.prepare('UPDATE orbit_v2_members SET active=0 WHERE github_id=42').run();
    const before=requests.length;assert.equal((await call('/api/oj/catalog')).status,401);assert.equal(requests.length,before);
  });
  await t.test('staging callback activates only the intersection of D1 and canonical roster',async()=>{
    const accept=async code=>{
      const begin=await call('/auth/start');assert.equal(begin.status,303);
      const state=new URL(begin.headers.get('Location')).searchParams.get('state');
      const flow=begin.headers.getSetCookie().find(s=>s.startsWith('__Host-orbit_v2_flow=')).split(';')[0];
      return call('/auth/callback?state='+state+'&code='+code,{headers:{Cookie:flow}});
    };
    await db.prepare('UPDATE orbit_v2_members SET active=1 WHERE github_id=42').run();
    const n=requests.length;
    assert.equal((await accept('unknown')).headers.get('Location'),'/?login_error=not_invited');
    assert.ok(!requests.slice(n).some(([,p])=>p.includes('Users')));
    const roster=fixtures.roster;fixtures.roster={members:[roster.members[1]]};
    assert.equal((await accept('allowed')).headers.get('Location'),'/?login_error=not_invited');
    fixtures.roster=roster;
    const ok=await accept('allowed');assert.equal(ok.headers.get('Location'),'/');
    const active=ok.headers.getSetCookie().find(s=>s.startsWith('__Host-orbit_v2_session=')).split(';')[0];
    assert.deepEqual(await (await call('/api/me',{headers:{Cookie:active}})).json(),{login:'alice',role:'member'});
  });

});
