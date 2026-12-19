import {gatewayEnabled, gatewayRoute, canonicalMember, serveGateway} from './gateway.mjs';
import {SUBMISSIONS_ROUTE, submissionsEnabled, serveSubmissions, previewSubmissionsState} from './staging/submissions-route.mjs';
import {createPreviewWriteStorage,previewBackendReady,configuredMailIds} from './staging/preview-storage.mjs';
import {mailRoute, serveMail, mailAvailable} from './staging/mail-api.mjs';
// Standalone Pages advanced-mode Worker. Never publish this directory as static files.
const flowCookie = '__Host-orbit_v2_flow', sessionCookie = '__Host-orbit_v2_session';
const flowAge = 300, sessionAge = 7 * 86400;
const headers = {'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY'};
const assets = new Set(['/', '/login.css', '/login.mjs']);
const roles = new Set(['member','admin','owner']);
const seconds = () => Math.floor(Date.now()/1000);
const random = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), x => x.toString(16).padStart(2,'0')).join('');
async function digest(s) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
  return btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
}
function readCookie(req, name) {
  const vals = (req.headers.get('Cookie') || '').split(';').map(c=>c.trim()).filter(c=>c.startsWith(name+'='));
  const v = vals.length === 1 ? vals[0].slice(name.length+1) : '';
  return /^[a-f0-9]{64}$/.test(v) ? v : null;
}
const cookie = (k,v,t) => `${k}=${v}; Path=/; Max-Age=${t}; Secure; HttpOnly; SameSite=Lax`;
function reply(status,body=null,extra={},cookies=[]) {
  const h=new Headers({...headers,...extra});
  for(const c of cookies) h.append('Set-Cookie',c);
  return new Response(body,{status,headers:h});
}
const json=(status,obj,cookies=[])=>reply(status,JSON.stringify(obj),{'Content-Type':'application/json; charset=utf-8'},cookies);
const redirect=(where,cookies=[])=>reply(303,null,{Location:where},cookies);
const badLogin=kind=>redirect('/?login_error='+kind,[cookie(flowCookie,'',0)]);
const cleanedSession=()=>cookie(sessionCookie,'',0);
async function providerJson(url, options) {
  // Fixed external destinations only; no forwarding of arbitrary headers or paths.
  const res=await fetch(url,{...options,redirect:'manual',signal:AbortSignal.timeout(10000)});
  if(!res.ok) throw new Error('provider');
  return await res.json();
}
async function start(req,env) {
  if(req.headers.get('Sec-Fetch-Site')==='cross-site') return json(403,{error:'origin'});
  const state=random(), verifier=random(), now=seconds();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM orbit_v2_oauth WHERE expires <= ?').bind(now),
    env.DB.prepare('DELETE FROM orbit_v2_sessions WHERE expires <= ?').bind(now),
    env.DB.prepare('INSERT INTO orbit_v2_oauth(state_hash,verifier,expires) VALUES (?,?,?)').bind(await digest(state),verifier,now+flowAge)
  ]);
  const dest=new URL('https://github.com/login/oauth/authorize');
  dest.search=new URLSearchParams({client_id:env.GITHUB_CLIENT_ID,redirect_uri:env.APP_ORIGIN+'/auth/callback',state,code_challenge:await digest(verifier),code_challenge_method:'S256',scope:''});
  return redirect(dest.href,[cookie(flowCookie,state,flowAge)]);
}
async function callback(req,env,u) {
  const params=u.searchParams, state=readCookie(req,flowCookie);
  if(!state || params.getAll('state').length!==1 || params.get('state')!==state) return badLogin('expired');
  const pending=await env.DB.prepare('DELETE FROM orbit_v2_oauth WHERE state_hash=? AND expires>? RETURNING verifier').bind(await digest(state),seconds()).first();
  if(!pending) return badLogin('expired');
  const code=params.get('code');
  if(params.has('error') || params.getAll('code').length!==1 || !code || !/^[\x21-\x7e]{1,256}$/.test(code)) return badLogin('provider');
  let user;
  try {
    const token=await providerJson('https://github.com/login/oauth/access_token',{method:'POST',headers:{Accept:'application/json'},body:new URLSearchParams({client_id:env.GITHUB_CLIENT_ID,client_secret:env.GITHUB_CLIENT_SECRET,redirect_uri:env.APP_ORIGIN+'/auth/callback',code,code_verifier:pending.verifier})});
    if(typeof token.access_token!=='string' || !/^[\x21-\x7e]{1,1024}$/.test(token.access_token) || token.scope!=='' || String(token.token_type).toLowerCase()!=='bearer') return badLogin('provider');
    user=await providerJson('https://api.github.com/user',{headers:{Accept:'application/vnd.github+json',Authorization:'Bearer '+token.access_token,'User-Agent':'orbit-oj-auth-v2'}});
  } catch {return badLogin('provider');}
  if(!Number.isSafeInteger(user?.id) || user.id<1 || typeof user.login!=='string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(user.login)) return badLogin('provider');
  if(gatewayEnabled(env)) {
    const candidate=await env.DB.prepare('SELECT role FROM orbit_v2_members WHERE github_id=? AND active=1').bind(user.id).first();
    if(!candidate||!await canonicalMember(env,user.id,candidate.role)) return badLogin('not_invited');
  }
  const sid=random(), now=seconds();
  // Activation is an explicit operator decision. A GitHub login is not enrollment.
  const insert=env.DB.prepare(`INSERT INTO orbit_v2_sessions(session_hash,github_id,login,expires)
    SELECT ?,github_id,?,? FROM orbit_v2_members WHERE github_id=? AND active=1 AND role IN ('member','admin','owner')`).bind(await digest(sid),user.login,now+sessionAge,user.id);
  const old=readCookie(req,sessionCookie);
  const results=await env.DB.batch(old?[env.DB.prepare('DELETE FROM orbit_v2_sessions WHERE session_hash=?').bind(await digest(old)),insert]:[insert]);
  if(results.at(-1).meta.changes!==1) return redirect('/?login_error=not_invited',[cookie(flowCookie,'',0),cleanedSession()]);
  return redirect('/',[cookie(flowCookie,'',0),cookie(sessionCookie,sid,sessionAge)]);
}
function optionsForMail(env,member,enabled) {
  const id=String(member.github_id);
  if(!enabled || !configuredMailIds(env).includes(id))return {enabled:false};
  const real=createPreviewWriteStorage(env);
  const active=()=>env.DB.prepare('SELECT github_id FROM orbit_v2_members WHERE github_id=? AND active=1')
    .bind(member.github_id).first();
  const storage={
    async snapshot(scope) {
      if(!await active())throw Error('Mail preview member inactive');
      return real.snapshot(scope);
    },
    readMailLetter:(head,key)=>real.readMailLetter(head,key),
    async compareAndWrite(scope,head,files) {
      if(!await active())return false;
      return real.compareAndWrite(scope,head,files);
    },
  };
  return {enabled,origin:env.APP_ORIGIN,session:{id},storage,async consumeQuota({actor}) {
    if(actor!==id)return false;
    const win=Math.floor(seconds()/60);
    return !!(await env.DB.prepare(`INSERT INTO orbit_v2_preview_mail_limits(actor,win,count) VALUES (?,?,1)
      ON CONFLICT(actor) DO UPDATE SET win=excluded.win,count=CASE WHEN win=excluded.win THEN count+1 ELSE 1 END
      WHERE win<>excluded.win OR count<8 RETURNING actor`).bind(id,win).first());
  }};
}
async function route(req,env,u) {
  const p=u.pathname;
  if(assets.has(p)) {
    if(!['GET','HEAD'].includes(req.method)) return reply(405,null,{Allow:'GET, HEAD'});
    // No browser cookies or callback query strings passed to the asset handler.
    const r=await env.ASSETS.fetch(new Request(u.origin+p,{method:req.method}));
    const h=new Headers(r.headers);
    for(const [k,v] of Object.entries(headers)) h.set(k,v);
    h.set('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
    return new Response(r.body,{status:r.status,headers:h});
  }
  const preview=p==='/preview';
  const previewEnabled=gatewayEnabled(env)&&env.ORBIT_PREVIEW_ASSET==='enabled';
  const mailReady=previewEnabled&&env.ORBIT_MAIL_PREVIEW==='enabled'&&previewBackendReady(env,'Mail');
  const isMail=mailRoute(p);
  if(isMail&&!mailReady)return json(404,{error:'not_found'});
  const submissionsReady=submissionsEnabled(env)&&previewBackendReady(env,'Submissions');
  if(preview&&!previewEnabled) return json(404,{error:'not_found'});
  if(preview&&!['GET','HEAD'].includes(req.method)) return reply(405,null,{Allow:'GET, HEAD'});
  if(p===SUBMISSIONS_ROUTE&&!submissionsReady) return json(404,{error:'not_found'});
  if(gatewayRoute(p)&&!gatewayEnabled(env)) return json(404,{error:'not_found'});
  const method=(preview||isMail)?req.method:p===SUBMISSIONS_ROUTE?'POST':gatewayRoute(p)?'GET':({'/auth/start':'GET','/auth/callback':'GET','/api/me':'GET','/auth/logout':'POST'})[p];
  if(!method) return json(404,{error:'not_found'});
  if(req.method!==method) return reply(405,null,{Allow:method});
  if((p==='/auth/start'||p==='/auth/callback')&&(!env.GITHUB_CLIENT_ID||!env.GITHUB_CLIENT_SECRET)) return badLogin('service');
  if(p==='/auth/start') return start(req,env);
  if(p==='/auth/callback') return callback(req,env,u);
  const sid=readCookie(req,sessionCookie);
  if(p==='/auth/logout') {
    if(req.headers.get('Origin')!==env.APP_ORIGIN) return json(403,{error:'origin'});
    if(sid) await env.DB.prepare('DELETE FROM orbit_v2_sessions WHERE session_hash=?').bind(await digest(sid)).run();
    return reply(204,null,{},[cleanedSession(),cookie(flowCookie,'',0)]);
  }
  if(!sid) return preview?redirect('/'):json(401,{error:'signed_out'});
  const member=await env.DB.prepare(`SELECT s.login,s.github_id,m.role FROM orbit_v2_sessions s JOIN orbit_v2_members m ON m.github_id=s.github_id
    WHERE s.session_hash=? AND s.expires>? AND m.active=1`).bind(await digest(sid),seconds()).first();
  if(!member || !roles.has(member.role)) return preview?redirect('/',[cleanedSession()]):json(401,{error:'signed_out'},[cleanedSession()]);
  if(preview){
    if(!await canonicalMember(env,member.github_id,member.role)) return redirect('/');
    const r=await env.ASSETS.fetch(new Request(u.origin+'/preview.html',{method:req.method}));
    // The full app already has a generated hash-based script CSP in its HTML.
    // A second script-src policy here would reject its verified inline bundle.
    const h=new Headers(r.headers);
    for(const [k,v] of Object.entries(headers)) h.set(k,v);
    h.set('Content-Security-Policy',"frame-ancestors 'none'; base-uri 'none'");
    return new Response(r.body,{status:r.status,headers:h});
  }
  if(isMail) {
    if(!configuredMailIds(env).includes(String(member.github_id)))return json(403,{error:'mail_not_granted'});
    return serveMail(req,optionsForMail(env,member,mailReady));
  }
  if(p===SUBMISSIONS_ROUTE) return serveSubmissions(req,env,member,createPreviewWriteStorage);
  if(gatewayRoute(p)) return serveGateway(req,env,u,member,{previewState:submissionsReady?()=>previewSubmissionsState(env,member,createPreviewWriteStorage(env)):null});
  if(gatewayEnabled(env)) {
    const effective=await canonicalMember(env,member.github_id,member.role);
    if(!effective) return json(401,{error:'signed_out'});
    return json(200,{login:member.login,role:effective.role,...(previewEnabled?{readPreview:true}:{}),...(submissionsReady?{submissionsWrite:true}:{}),...(mailReady&&await mailAvailable(optionsForMail(env,member,true))?{mailPreview:true}:{})});
  }
  return json(200,{login:member.login,role:member.role});
}
export default {async fetch(req,env) {
  const u=new URL(req.url);
  if(u.protocol!=='https:' || u.origin!==env.APP_ORIGIN) return json(403,{error:'origin'});
  try {return await route(req,env,u);} catch {
    return ['/auth/start','/auth/callback'].includes(u.pathname)?badLogin('service'):json(503,{error:'unavailable'});
  }
}};
