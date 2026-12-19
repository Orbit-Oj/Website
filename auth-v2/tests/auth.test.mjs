import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {readFile} from 'node:fs/promises';
import {Miniflare} from 'miniflare';

// Real workerd and local D1. Only the two GitHub endpoints are in-process fixtures.
const origin='https://auth.example', hash=s=>createHash('sha256').update(s).digest('base64url');
const key=(r,n)=>(r.headers.getSetCookie().find(s=>s.startsWith(n+'='))||'').split(';')[0];
const sql=await readFile(new URL('../migrations/0001_auth.sql',import.meta.url),'utf8');
test('OAuth pilot / public contract', async t=>{
  const challenges=new Map(); let requests=0, assetHits=0;
  const mf=new Miniflare({modules:true,modulesRoot:fileURLToPath(new URL('../..',import.meta.url)),scriptPath:fileURLToPath(new URL('../worker.mjs',import.meta.url)),compatibilityDate:'2025-11-01',d1Databases:['DB'],bindings:{APP_ORIGIN:origin,GITHUB_CLIENT_ID:'fixture-client',GITHUB_CLIENT_SECRET:'fixture-secret'},serviceBindings:{ASSETS:async req=>{assetHits++;assert.equal(req.headers.get('Cookie'),null);assert.equal(new URL(req.url).search,'');return new Response('asset');}},outboundService:async req=>{
    requests++;
    if(req.url==='https://github.com/login/oauth/access_token') {
      assert.equal(req.method,'POST');const q=new URLSearchParams(await req.text());const code=q.get('code');
      assert.equal(hash(q.get('code_verifier')),challenges.get(code));assert.equal(q.get('redirect_uri'),origin+'/auth/callback');assert.equal(q.get('client_secret'),'fixture-secret');
      if(code==='unavailable') return new Response(null,{status:503});
      return Response.json({access_token:'fixture-token-'+code,token_type:'bearer',scope:code==='extra-scope'?'repo':''});
    }
    assert.equal(req.url,'https://api.github.com/user');const bearer=req.headers.get('Authorization');
    return Response.json({id:bearer.endsWith('not-invited')?99:42,login:'alice'});
  }});
  t.after(()=>mf.dispose());
  const db=await mf.getD1Database('DB');
  // Use individual migration statements (the trigger contains a nested semicolon).
  for(const s of sql.replace(/^--.*$/gm,'').trim().split(/;\s*(?=CREATE\b|$)/i).filter(Boolean)) await db.prepare(s).run();
  await db.prepare("INSERT INTO orbit_v2_members VALUES (42,'member',1)").run();
  const call=(p,o={})=>mf.dispatchFetch(origin+p,{redirect:'manual',...o});
  async function begin(code) {
    const r=await call('/auth/start?next=https://unused.example/');assert.equal(r.status,303);
    const dest=new URL(r.headers.get('Location'));assert.equal(dest.origin,'https://github.com');assert.equal(dest.pathname,'/login/oauth/authorize');
    assert.equal(dest.searchParams.get('scope'),'');assert.equal(dest.searchParams.get('code_challenge_method'),'S256');assert.equal(dest.searchParams.get('redirect_uri'),origin+'/auth/callback');
    challenges.set(code,dest.searchParams.get('code_challenge'));const state=dest.searchParams.get('state');
    const flow=key(r,'__Host-orbit_v2_flow');assert.equal(flow.split('=')[1],state);assert.match(r.headers.get('set-cookie'),/Secure; HttpOnly; SameSite=Lax/);
    return {flow,state,path:'/auth/callback?state='+state+'&code='+code};
  }
  const cookies=c=>({headers:{Cookie:c}});
  let sid;
  await t.test('assets allowlist, method contracts, origin, guest',async()=>{
    for(const p of ['/', '/login.css','/login.mjs']) assert.equal(await (await call(p+'?ignored=1',cookies('unused=x'))).text(),'asset');
    for(const p of ['/worker.mjs','/migrations/0001_auth.sql','/api/demo-private']) assert.equal((await call(p)).status,404);
    assert.equal(assetHits,3);assert.equal((await call('/auth/logout')).status,405);assert.equal((await call('/auth/start',{method:'POST'})).status,405);
    assert.equal((await mf.dispatchFetch('https://other.example/auth/start')).status,403);
    assert.equal((await call('/api/me')).status,401);
  });
  await t.test('state bound to this browser, expiring, one use; no provider call on invalid state',async()=>{
    const a=await begin('state');assert.equal((await call(a.path)).headers.get('location'),'/?login_error=expired');
    assert.equal((await call(a.path+'&state='+a.state,cookies(a.flow))).headers.get('location'),'/?login_error=expired');
    await db.prepare('UPDATE orbit_v2_oauth SET expires=0 WHERE state_hash=?').bind(hash(a.state)).run();
    assert.equal((await call(a.path,cookies(a.flow))).headers.get('location'),'/?login_error=expired');
    assert.equal(requests,0);
  });
  await t.test('GitHub cancellation, extra scope, provider outage, and uninvited are separate from membership',async()=>{
    for(const c of ['not-invited','extra-scope','unavailable','cancel']) {
      const a=await begin(c);const res=await call(c==='cancel'?'/auth/callback?error=access_denied&state='+a.state:a.path,cookies(a.flow));
      assert.equal(res.headers.get('location'),c==='not-invited'?'/?login_error=not_invited':'/?login_error=provider');
      assert.ok(!key(res,'__Host-orbit_v2_session').split('=')[1]);
      assert.equal((await call(a.path,cookies(a.flow))).headers.get('location'),'/?login_error=expired');
    }
  });
  async function signIn(code,old='') {
    const a=await begin(code);const r=await call(a.path,cookies(a.flow+(old?'; '+old:'')));assert.equal(r.status,303);assert.equal(r.headers.get('location'),'/');
    const c=key(r,'__Host-orbit_v2_session');assert.match(c,/^__Host-orbit_v2_session=[a-f0-9]{64}$/);assert.match(r.headers.getSetCookie().find(s=>s.startsWith(c+';')),/Path=\/; Max-Age=604800; Secure; HttpOnly; SameSite=Lax/);return c;
  }
  await t.test('short identity payload; session survives reload; rotation; only hashed session ID stored',async()=>{
    sid=await signIn('first');const old=sid;sid=await signIn('second',sid);assert.notEqual(sid,old);assert.equal((await call('/api/me',cookies(old))).status,401);
    for(let i=0;i<2;i++) {const r=await call('/api/me',cookies(sid));assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'no-store');assert.equal(r.headers.get('access-control-allow-origin'),null);assert.deepEqual(await r.json(),{login:'alice',role:'member'});}
    assert.equal((await db.prepare('SELECT session_hash FROM orbit_v2_sessions').first()).session_hash,hash(sid.split('=')[1]));
  });
  await t.test('role updated immediately; disabled membership cannot regain an old session when reenabled',async()=>{
    await db.prepare("UPDATE orbit_v2_members SET role='admin' WHERE github_id=42").run();assert.equal((await (await call('/api/me',cookies(sid))).json()).role,'admin');
    await db.prepare('UPDATE orbit_v2_members SET active=0 WHERE github_id=42').run();assert.equal((await call('/api/me',cookies(sid))).status,401);
    await db.prepare('UPDATE orbit_v2_members SET active=1 WHERE github_id=42').run();assert.equal((await call('/api/me',cookies(sid))).status,401);
  });
  await t.test('same-origin logout invalidates session, explicit expiry, removal cascades',async()=>{
    sid=await signIn('logout');assert.equal((await call('/auth/logout',{method:'POST',headers:{Origin:'https://other.example',Cookie:sid}})).status,403);assert.equal((await call('/api/me',cookies(sid))).status,200);
    assert.equal((await call('/auth/logout',{method:'POST',headers:{Origin:origin,Cookie:sid}})).status,204);assert.equal((await call('/api/me',cookies(sid))).status,401);
    sid=await signIn('expires');await db.prepare('UPDATE orbit_v2_sessions SET expires=0').run();assert.equal((await call('/api/me',cookies(sid))).status,401);
    sid=await signIn('removed');await db.prepare('DELETE FROM orbit_v2_members WHERE github_id=42').run();assert.equal((await call('/api/me',cookies(sid))).status,401);assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM orbit_v2_sessions').first()).n,0);
  });
});
