import {INVITE_ROUTE,invitesReady,inviteDigest,readInviteStart,redeemInvite,serveInviteCodes} from './staging/invite-codes.mjs';
import {MEMBER_PROFILE_ROUTE,serveMemberProfile} from './staging/member-profiles.mjs';
import {publicAvatarPath,publicGithubAvatar} from './staging/network-assets.mjs';
import {WORK_TICKETS_ROUTE,PUBLIC_WORK_TICKETS_ROUTE,TICKET_PUBLICATION_ROUTE,workTicketsEnabled,serveWorkTickets,servePublicWorkTickets} from './staging/work-tickets.mjs';
import {BINDING_PROOF_ROUTE,bindingProofEnabled,serveBindingProof} from './staging/binding-proof.mjs';
import {AT_RESULTS_ROUTE,atResultsEnabled,serveAtResults} from './staging/at-results.mjs';
import {YBT_RESULTS_ROUTE,ybtResultsEnabled,serveYbtResults} from './staging/ybt-results.mjs';
import {cfImportEnabled} from './staging/cf-practice.mjs';
import {gatewayEnabled, gatewayRoute, canonicalMember, serveGateway,readWriterRoster} from './gateway.mjs';
import {SUBMISSIONS_ROUTE, submissionsEnabled, serveSubmissions, previewSubmissionsState} from './staging/submissions-route.mjs';
import {createPreviewWriteStorage,previewBackendReady,configuredMailIds} from './staging/preview-storage.mjs';
import {mailRoute, serveMail, mailAvailable} from './staging/mail-api.mjs';
import {ENROLLMENT_ROUTE,enrollmentEnabled,observeEnrollment,readFreshSiteRoster,serveEnrollment} from './staging/enrollment.mjs';
import {MANAGED_MAIL_ROUTE,managedMailConfig,serveManagedMail} from './staging/managed-mail.mjs';
import {MEMBER_PERMISSIONS_ROUTE,memberPermissionsEnabled,readMemberPolicy,readPolicyMap,overlayMemberRoster,activeMailPolicyIds,serveMemberPermissions} from './staging/member-permissions.mjs';
import {LUOGU_PRACTICE_ROUTE,luoguPracticeEnabled,serveLuoguPractice} from './staging/luogu-practice.mjs';
// Standalone Pages advanced-mode Worker. Never publish this directory as static files.
const flowCookie = '__Host-orbit_v2_flow', sessionCookie = '__Host-orbit_v2_session';
const flowAge = 300, sessionAge = 7 * 86400;
const headers = {'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY'};
const assets = new Set(['/', '/login.css', '/login.mjs', '/network-mode.mjs']);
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
async function start(req,env,inviteReady) {
  if(req.headers.get('Sec-Fetch-Site')==='cross-site') return json(403,{error:'origin'});
  if(!['GET','POST'].includes(req.method))return reply(405,null,{Allow:'GET, POST'});
  let invited=null;
  if(req.method==='POST'){
    if(req.headers.get('Origin')!==env.APP_ORIGIN)return json(403,{error:'origin'});
    if(!inviteReady)return badLogin('invite_unavailable');
    const code=await readInviteStart(req);
    if(!code)return badLogin('invite_format');
    invited=await inviteDigest(env.GITHUB_CLIENT_SECRET,code);
  }
  const state=random(), verifier=random(), now=seconds();
  const stateHash=await digest(state);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM orbit_v2_oauth WHERE expires <= ?').bind(now),
    env.DB.prepare('DELETE FROM orbit_v2_sessions WHERE expires <= ?').bind(now),
    env.DB.prepare('INSERT INTO orbit_v2_oauth(state_hash,verifier,expires) VALUES (?,?,?)').bind(stateHash,verifier,now+flowAge),
    ...(inviteReady?[env.DB.prepare('DELETE FROM orbit_v2_invite_flows WHERE expires<=?').bind(now)]:[]),
    ...(invited?[env.DB.prepare('INSERT INTO orbit_v2_invite_flows(state_hash,code_digest,expires) VALUES (?,?,?)').bind(stateHash,invited,now+flowAge)]:[])
  ]);
  const dest=new URL('https://github.com/login/oauth/authorize');
  dest.search=new URLSearchParams({client_id:env.GITHUB_CLIENT_ID,redirect_uri:env.APP_ORIGIN+'/auth/callback',state,code_challenge:await digest(verifier),code_challenge_method:'S256',scope:''});
  return redirect(dest.href,[cookie(flowCookie,state,flowAge)]);
}
const level=['member','admin','owner'];
const baseRuntimeRoster=env=>readWriterRoster(env).then(r=>enrollmentEnabled(env)?readFreshSiteRoster(env.DB,r.members):r);
async function runtimeRoster(env){
  const base=await baseRuntimeRoster(env);
  return memberPermissionsEnabled(env)?overlayMemberRoster(base,await readPolicyMap(env.DB)):base;
}
async function runtimeMailGrants(env){
  // This resolver is only for the legacy encrypted inbox. The newly managed
  // mailbox defaults to every approved member independently.
  const allowed=configuredMailIds(env);
  if(!allowed.length||!memberPermissionsEnabled(env))return allowed;
  const policyIds=new Set(await activeMailPolicyIds(env.DB));
  return allowed.filter(id=>policyIds.has(id));
}
async function resolvedMember(env,id,role){
  if(!enrollmentEnabled(env))return canonicalMember(env,id,role);
  const roster=await runtimeRoster(env), found=roster.members.find(x=>x.id===String(id));
  const a=level.indexOf(role), b=level.indexOf(found?.role);
  if(a<0||b<0)return null;
  const localElevated=memberPermissionsEnabled(env)&&role==='member'&&found.role==='admin';
  return {...found,role:localElevated?'admin':level[Math.min(a,b)]};
}
const runtimeStorage=(env,session,readRoster)=>createPreviewWriteStorage(env,{session,
  ...(enrollmentEnabled(env)?{readRoster:readRoster??(()=>runtimeRoster(env))}:{}),
  ...(memberPermissionsEnabled(env)?{memberPolicy:true,mailGrants:()=>runtimeMailGrants(env)}:{})});
async function callback(req,env,u,inviteReady) {
  const params=u.searchParams, state=readCookie(req,flowCookie);
  if(!state || params.getAll('state').length!==1 || params.get('state')!==state) return badLogin('expired');
  const stateHash=await digest(state),callbackAt=seconds();
  const pending=await env.DB.prepare('DELETE FROM orbit_v2_oauth WHERE state_hash=? AND expires>? RETURNING verifier').bind(stateHash,callbackAt).first();
  if(!pending) return badLogin('expired');
  const intendedInvite=inviteReady?await env.DB.prepare('DELETE FROM orbit_v2_invite_flows WHERE state_hash=? AND expires>? RETURNING code_digest').bind(stateHash,callbackAt).first():null;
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
    let candidate=await env.DB.prepare('SELECT role FROM orbit_v2_members WHERE github_id=? AND active=1').bind(user.id).first();
    if(enrollmentEnabled(env)) {
      if(!candidate||candidate.role==='member'){
        if(intendedInvite){
          const outcome=await redeemInvite({db:env.DB,codeDigest:intendedInvite.code_digest,user,readRoster:()=>runtimeRoster(env),memberPolicy:memberPermissionsEnabled(env)});
          if(!['approved','already_approved'].includes(outcome))return redirect('/?login_error='+(outcome==='rate_limited'?'invite_rate':'invite_invalid'),[cookie(flowCookie,'',0),cleanedSession()]);
          candidate=await env.DB.prepare('SELECT role FROM orbit_v2_members WHERE github_id=? AND active=1').bind(user.id).first();
        }
        const observed=await observeEnrollment(env.DB,user);
        if(observed!=='approved')return redirect('/?login_error='+ (observed==='pending'?'awaiting_review':'enrollment_closed'),[cookie(flowCookie,'',0),cleanedSession()]);
      }
    }
    if(memberPermissionsEnabled(env)&&candidate?.role==='member'&&!(await readMemberPolicy(env.DB,String(user.id))).permissions.basicAccess)
      return badLogin('access_disabled');
    if(!candidate||!await resolvedMember(env,user.id,candidate.role)) return badLogin('not_invited');
  }
  const sid=random(), now=seconds();
  // Activation is an explicit operator decision. A GitHub login is not enrollment.
  const accessCheck=memberPermissionsEnabled(env)?` AND (role<>'member' OR NOT EXISTS(
      SELECT 1 FROM orbit_v2_member_permissions p WHERE p.github_id=orbit_v2_members.github_id AND p.basic_access=0))`:'';
  const insert=env.DB.prepare(`INSERT INTO orbit_v2_sessions(session_hash,github_id,login,expires)
    SELECT ?,github_id,?,? FROM orbit_v2_members WHERE github_id=? AND active=1 AND role IN ('member','admin','owner')`+accessCheck).bind(await digest(sid),user.login,now+sessionAge,user.id);
  const old=readCookie(req,sessionCookie);
  const results=await env.DB.batch(old?[env.DB.prepare('DELETE FROM orbit_v2_sessions WHERE session_hash=?').bind(await digest(old)),insert]:[insert]);
  if(results.at(-1).meta.changes!==1) return redirect('/?login_error=not_invited',[cookie(flowCookie,'',0),cleanedSession()]);
  return redirect('/',[cookie(flowCookie,'',0),cookie(sessionCookie,sid,sessionAge)]);
}
function optionsForMail(env,member,enabled,granted) {
  const id=String(member.github_id);
  if(!enabled || !granted.includes(id))return {enabled:false};
  const real=runtimeStorage(env,member);
  const active=()=>env.DB.prepare(`SELECT m.github_id FROM orbit_v2_members m JOIN orbit_v2_sessions s ON s.github_id=m.github_id
    WHERE m.github_id=? AND m.active=1 AND s.session_hash=? AND s.expires>?`)
    .bind(member.github_id,member.session_hash,seconds()).first();
  const storage={
    async snapshot(scope,opts) {
      if(!await active())throw Error('Mail preview member inactive');
      return real.snapshot(scope,opts);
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
  const cleanData=env.ORBIT_PREVIEW_STORAGE==='d1-durable';
  const previewEnabled=gatewayEnabled(env)&&env.ORBIT_PREVIEW_ASSET==='enabled';
  if(p==='/api/network-hint'){
    if(!cleanData||!previewEnabled||u.search)return reply(404);
    if(req.method!=='GET')return reply(405,null,{Allow:'GET'});
    return json(200,{offer:req.cf?.country==='CN'&&!readCookie(req,sessionCookie)});
  }
  if(publicAvatarPath.test(p))return cleanData&&previewEnabled?publicGithubAvatar(req,u,headers):reply(404);
  if(p==='/app'||p==='/app-cache-sw.js'||p==='/app-shell.html'){
    if(!cleanData||!previewEnabled||(p!=='/app'&&u.search))return reply(404,null);
    if(!['GET','HEAD'].includes(req.method))return p==='/app'?reply(405,null,{Allow:'GET, HEAD'}):reply(404,null);
    // preview.html is a generic generated shell: no session, private data,
    // personalized HTML, or cookies are sent upstream or stored locally.
    const shell=p!=='/app-cache-sw.js';
    const r=await env.ASSETS.fetch(new Request(u.origin+(shell?'/preview.html':p),{method:req.method}));
    if(!r.ok)return reply(404,null);
    const h=new Headers(r.headers);
    for(const [k,v] of Object.entries(headers))h.set(k,v);
    h.delete('Set-Cookie');
    h.set('Cache-Control','no-cache');
    if(shell){
      h.set('Content-Type','text/html; charset=utf-8');
      h.set('X-Orbit-Public-Shell','v1');
      h.set('Content-Security-Policy',"frame-ancestors 'none'; base-uri 'none'");
    }else{
      h.set('Content-Type','text/javascript; charset=utf-8');
      h.set('Service-Worker-Allowed','/app');
    }
    return new Response(r.body,{status:r.status,headers:h});
  }
  if(/^\/statement-renderer-[a-f0-9]{64}\.js$/.test(p)){
    if(!previewEnabled||u.search||!['GET','HEAD'].includes(req.method))return reply(404,null);
    // Serve only the explicit public build asset; never send session cookies upstream.
    const r=await env.ASSETS.fetch(new Request(u.origin+p,{method:req.method,redirect:'manual'}));
    if(!r.ok||! /^(?:application|text)\/javascript(?:;|$)/i.test(r.headers.get('Content-Type')||''))return reply(404,null);
    const h=new Headers(r.headers);
    for(const [k,v] of Object.entries(headers))h.set(k,v);
    h.delete('Set-Cookie');
    h.set('Cache-Control','public, max-age=31536000, immutable');
    h.set('Cross-Origin-Resource-Policy','same-origin');
    return new Response(r.body,{status:r.status,headers:h});
  }
  if(p==='/orbit-oj-helper.zip'){
    if(!previewEnabled||u.search||!['GET','HEAD'].includes(req.method))return reply(404,null);
    const r=await env.ASSETS.fetch(new Request(u.origin+p,{method:req.method,redirect:'manual'}));
    if(!r.ok)return reply(404,null);
    return new Response(r.body,{status:r.status,headers:{'Content-Type':'application/zip','Content-Disposition':'attachment; filename="Orbit-OJ-Helper.zip"','Cache-Control':'no-cache','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'}});
  }
  if(p==='/public-index.bin'){
    if(u.search||!['GET','HEAD'].includes(req.method))return reply(404,null);
    const r=await env.ASSETS.fetch(new Request(u.origin+p,{method:req.method}));
    if(!r.ok)return reply(404,null);
    return new Response(r.body,{status:r.status,headers:{'Content-Type':'application/octet-stream','Cache-Control':'public, max-age=300','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'}});
  }
  if(p==='/helper-edge-privacy.html'||p==='/helper-edge-privacy'){
    if(!['GET','HEAD'].includes(req.method))return reply(405,null,{Allow:'GET, HEAD'});
    // Cloudflare Pages serves HTML assets through their canonical extensionless path.
    const r=await env.ASSETS.fetch(new Request(u.origin+'/helper-edge-privacy',{method:req.method}));
    if(!r.ok)return reply(404,null);
    return new Response(r.body,{status:r.status,headers:{...headers,'Content-Type':'text/html; charset=utf-8','Cache-Control':'public, max-age=300','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'; base-uri 'none'"}});
  }
  if(assets.has(p)) {
    if(!['GET','HEAD'].includes(req.method)) return reply(405,null,{Allow:'GET, HEAD'});
    // No browser cookies or callback query strings passed to the asset handler.
    const r=await env.ASSETS.fetch(new Request(u.origin+p,{method:req.method}));
    const h=new Headers(r.headers);
    for(const [k,v] of Object.entries(headers)) h.set(k,v);
    h.set('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
    return new Response(r.body,{status:r.status,headers:h});
  }
  if(p==='/preview'&&cleanData&&['GET','HEAD'].includes(req.method))return redirect('/app');
  const preview=p==='/preview';
  const mailReady=previewEnabled&&env.ORBIT_MAIL_PREVIEW==='enabled'&&previewBackendReady(env,'Mail');
  const archiveId=cleanData?/^\/api\/oj\/archives\/([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/.exec(p)?.[1]:null;
  const isMail=mailRoute(p), isEnrollment=p===ENROLLMENT_ROUTE, isMemberPermissions=p===MEMBER_PERMISSIONS_ROUTE;
  const policyEnabled=memberPermissionsEnabled(env), isManagedMail=p===MANAGED_MAIL_ROUTE;
  const isInvite=p===INVITE_ROUTE;
  const inviteReady=(isInvite||['/auth/start','/auth/callback','/api/me','/api/oj/profile'].includes(p))?gatewayEnabled(env)&&await invitesReady(env):false;
  if(isInvite&&!inviteReady)return json(404,{error:'not_found'});
  const guestFlags=p==='/api/me'&&enrollmentEnabled(env)?{enrollmentOpen:true,...(inviteReady?{invitesOpen:true}:{})}:{};
  const ticketsReady=workTicketsEnabled(env),isTickets=p===WORK_TICKETS_ROUTE||p===TICKET_PUBLICATION_ROUTE;
  if(p===PUBLIC_WORK_TICKETS_ROUTE)return servePublicWorkTickets(req,{enabled:ticketsReady,db:env.DB,origin:env.APP_ORIGIN});
  if(isTickets&&!ticketsReady)return json(404,{error:'not_found'});
  const managedConfig=cleanData&&previewEnabled&&enrollmentEnabled(env)&&env.DB?managedMailConfig(env):null;
  if(isManagedMail&&!managedConfig)return json(404,{error:'not_found'});
  if(isMemberPermissions&&!policyEnabled)return json(404,{error:'not_found'});
  if(isEnrollment&&!enrollmentEnabled(env))return json(404,{error:'not_found'});
  if(isMail&&!mailReady)return json(404,{error:'not_found'});
  const submissionsReady=submissionsEnabled(env)&&previewBackendReady(env,'Submissions');
  const isMemberProfile=p===MEMBER_PROFILE_ROUTE,memberProfilesReady=cleanData&&submissionsReady&&enrollmentEnabled(env)&&env.ORBIT_PREVIEW_STORAGE==='d1-durable';
  if(isMemberProfile&&!memberProfilesReady)return json(404,{error:'not_found'});
  if(preview&&!previewEnabled) return json(404,{error:'not_found'});
  if(preview&&!['GET','HEAD'].includes(req.method)) return reply(405,null,{Allow:'GET, HEAD'});
  if(p===SUBMISSIONS_ROUTE&&!submissionsReady) return json(404,{error:'not_found'});
  const isLuoguPractice=p===LUOGU_PRACTICE_ROUTE, luoguPracticeReady=submissionsReady&&luoguPracticeEnabled(env);
  const isAtResults=p===AT_RESULTS_ROUTE,atResultsReady=submissionsReady&&atResultsEnabled(env);
  const isYbtResults=p===YBT_RESULTS_ROUTE,ybtResultsReady=submissionsReady&&ybtResultsEnabled(env);
  if(isYbtResults&&!ybtResultsReady)return json(404,{error:'not_found'});
  const isBindingProof=p===BINDING_PROOF_ROUTE,bindingProofReady=submissionsReady&&bindingProofEnabled(env);
  if(isBindingProof&&!bindingProofReady)return json(404,{error:'not_found'});
  if(isAtResults&&!atResultsReady)return json(404,{error:'not_found'});
  if(isLuoguPractice&&!luoguPracticeReady)return json(404,{error:'not_found'});
  if(archiveId&&!submissionsReady)return json(404,{error:'not_found'});
  if(gatewayRoute(p)&&!gatewayEnabled(env)) return json(404,{error:'not_found'});
  const method=(preview||isMail||isManagedMail||isEnrollment||isMemberPermissions||isTickets||isMemberProfile||isInvite||p==='/auth/start')?req.method:(p===SUBMISSIONS_ROUTE||isLuoguPractice||isAtResults||isYbtResults||isBindingProof)?'POST':gatewayRoute(p)?'GET':({'/auth/start':'GET','/auth/callback':'GET','/api/me':'GET','/auth/logout':'POST'})[p];
  if(!method) return json(404,{error:'not_found'});
  if(req.method!==method) return reply(405,null,{Allow:method});
  if((p==='/auth/start'||p==='/auth/callback')&&(!env.GITHUB_CLIENT_ID||!env.GITHUB_CLIENT_SECRET)) return badLogin('service');
  if(p==='/auth/start') return start(req,env,inviteReady);
  if(p==='/auth/callback') return callback(req,env,u,inviteReady);
  const sid=readCookie(req,sessionCookie);
  if(p==='/auth/logout') {
    if(req.headers.get('Origin')!==env.APP_ORIGIN) return json(403,{error:'origin'});
    if(sid) await env.DB.prepare('DELETE FROM orbit_v2_sessions WHERE session_hash=?').bind(await digest(sid)).run();
    return reply(204,null,{},[cleanedSession(),cookie(flowCookie,'',0)]);
  }
  if(!sid) return preview?redirect('/'):json(401,{error:'signed_out',...guestFlags});
  const member=await env.DB.prepare(`SELECT s.login,s.github_id,s.session_hash,m.role FROM orbit_v2_sessions s JOIN orbit_v2_members m ON m.github_id=s.github_id
    WHERE s.session_hash=? AND s.expires>? AND m.active=1`).bind(await digest(sid),seconds()).first();
  if(!member || !roles.has(member.role)) return preview?redirect('/',[cleanedSession()]):json(401,{error:'signed_out',...guestFlags},[cleanedSession()]);
  const sitePolicy=policyEnabled?await readMemberPolicy(env.DB,String(member.github_id)):null;
  if(sitePolicy&&member.role==='member'){
    if(!sitePolicy.permissions.basicAccess)return preview?redirect('/',[cleanedSession()]):json(401,{error:'signed_out',...guestFlags},[cleanedSession()]);
    if(sitePolicy.specialAdmin)member.role='admin';
  }
  const permissions=sitePolicy?.permissions;
  if(preview){
    if(!await resolvedMember(env,member.github_id,member.role)) return redirect('/');
    const r=await env.ASSETS.fetch(new Request(u.origin+'/preview.html',{method:req.method}));
    // The full app already has a generated hash-based script CSP in its HTML.
    // A second script-src policy here would reject its verified inline bundle.
    const h=new Headers(r.headers);
    for(const [k,v] of Object.entries(headers)) h.set(k,v);
    h.set('Content-Security-Policy',"frame-ancestors 'none'; base-uri 'none'");
    return new Response(r.body,{status:r.status,headers:h});
  }
  if(isInvite)return serveInviteCodes(req,{db:env.DB,origin:env.APP_ORIGIN,session:member,readRoster:()=>runtimeRoster(env),memberPolicy:policyEnabled,secret:env.GITHUB_CLIENT_SECRET});
  if(isMemberProfile)return serveMemberProfile(req,{db:env.DB,origin:env.APP_ORIGIN,session:member,readRoster:()=>runtimeRoster(env),memberPolicy:policyEnabled});
  if(isBindingProof)return serveBindingProof(req,env,member,runtimeStorage(env,member));
  if(isYbtResults)return serveYbtResults(req,env,member,runtimeStorage(env,member));
  if(isAtResults)return serveAtResults(req,env,member,runtimeStorage(env,member));
  if(isLuoguPractice)return serveLuoguPractice(req,env,member,runtimeStorage(env,member));
  if(isMemberPermissions)return serveMemberPermissions(req,{enabled:policyEnabled,db:env.DB,origin:env.APP_ORIGIN,
    session:{id:String(member.github_id),hash:member.session_hash},
    authorizeOwner:async id=>(await canonicalMember(env,id,member.role))?.role==='owner',
    readBaseRoster:()=>baseRuntimeRoster(env)});
  if(isEnrollment)return serveEnrollment(req,{enabled:true,db:env.DB,origin:env.APP_ORIGIN,
    session:{id:String(member.github_id),hash:member.session_hash},
    authorizeOwner:async id=>(await canonicalMember(env,id,member.role))?.role==='owner'});
  if(isTickets)return serveWorkTickets(req,{enabled:ticketsReady,db:env.DB,origin:env.APP_ORIGIN,session:member,readRoster:()=>runtimeRoster(env)});
  if(isManagedMail){
    if(permissions?.managedMail===false)return json(403,{error:'mail_not_granted'});
    return serveManagedMail(req,{config:managedConfig,db:env.DB,origin:env.APP_ORIGIN,session:member,
      readRoster:()=>runtimeRoster(env),memberPolicy:policyEnabled});
  }
  if(isMail) {
    const ids=await runtimeMailGrants(env);
    if(permissions?.managedMail===false||!ids.includes(String(member.github_id)))return json(403,{error:'mail_not_granted'});
    return serveMail(req,optionsForMail(env,member,mailReady,ids));
  }
  if(archiveId) {
    if(u.search)return json(404,{error:'not_found'});
    if(!['same-origin',null].includes(req.headers.get('Sec-Fetch-Site')))return json(403,{error:'origin'});
    const store=runtimeStorage(env,member);
    const snap=await store.snapshot('Submissions',{archiveId});
    const row=snap.state.records?.['orbit-'+archiveId];
    if(row?.oj!=='orbit'||row.source!=='code/'+archiveId+'.txt'||(row.visibility!=='group'&&row.by!==String(member.github_id)))
      return json(404,{error:'not_found'});
    return json(200,{code:await store.readArchiveSource(snap.head,archiveId)});
  }
  if(p===SUBMISSIONS_ROUTE) return serveSubmissions(req,env,member,()=>runtimeStorage(env,member));
  if(gatewayRoute(p)) {
    // Reuse the same fresh roster for both authorization checks inside one
    // read-only request. No cache across requests or reuse on write paths.
    let roster;
    const readRoster=enrollmentEnabled(env)?()=>roster??=runtimeRoster(env):null;
    const profileGrants=mailReady&&p==='/api/oj/profile'?await runtimeMailGrants(env):[];
    const profileCapabilities=cleanData?actor=>({
      submissionsWrite:submissionsReady,
      ...(luoguPracticeReady?{luoguPracticeImport:true}:{}),
      ...(submissionsReady&&cfImportEnabled(env)?{cfPracticeImport:true}:{}),
      ...(atResultsReady?{atResults:true}:{}),...(ybtResultsReady?{ybtResults:true}:{}),
      ...(bindingProofReady?{bindingProof:true}:{}),
      ...(enrollmentEnabled(env)&&actor.role==='owner'?{enrollmentAdmin:true}:{}),
      ...(permissions?{permissions,...(actor.role==='owner'?{memberPermissionsAdmin:true}:{}),
        ...(submissionsReady&&permissions.discussionPost?{discussionWrite:true}:{})}:{}),
      // A configured mailbox can be loaded independently. Its API still
      // verifies the session, membership and mailbox scope on each access.
      ...(mailReady&&permissions?.managedMail!==false&&profileGrants.includes(actor.id)?{mailPreview:true}:{}),
      ...(ticketsReady?{tickets:true}:{}),
      ...(memberProfilesReady?{memberProfiles:true}:{}),
      ...(inviteReady&&['owner','admin'].includes(actor.role)?{inviteAdmin:true}:{}),
      ...(managedConfig&&permissions?.managedMail!==false?{managedMail:true}:{})
    }):null;
    return serveGateway(req,env,u,member,{
      previewState:submissionsReady?path=>previewSubmissionsState(env,member,runtimeStorage(env,member,readRoster),
        cleanData&&path==='/api/oj/profile'?{profileBindingsOnly:true}:undefined):null,
      runtimeRoster:readRoster,noLegacyState:cleanData,profileCapabilities,localRoles:policyEnabled
    });
  }
  if(gatewayEnabled(env)) {
    const effective=await resolvedMember(env,member.github_id,member.role);
    if(!effective) return json(401,{error:'signed_out'});
    const meGrants=mailReady?await runtimeMailGrants(env):[];
    return json(200,{login:enrollmentEnabled(env)?effective.login:member.login,role:effective.role,
      ...(permissions?{permissions,...(effective.role==='owner'?{memberPermissionsAdmin:true}:{}),
        ...(submissionsReady&&permissions.discussionPost?{discussionWrite:true}:{})}:{}),...(previewEnabled?{readPreview:true}:{}),...(submissionsReady?{submissionsWrite:true}:{}),...(cleanData?{cleanData:true}:{}),...(atResultsReady?{atResults:true}:{}),...(ybtResultsReady?{ybtResults:true}:{}),...(bindingProofReady?{bindingProof:true}:{}),...(luoguPracticeReady?{luoguPracticeImport:true}:{}),...(submissionsReady&&cfImportEnabled(env)?{cfPracticeImport:true}:{}) ,...(enrollmentEnabled(env)&&effective.role==='owner'?{enrollmentAdmin:true}:{}),...(mailReady&&permissions?.managedMail!==false&&await mailAvailable(optionsForMail(env,member,true,meGrants))?{mailPreview:true}:{}),
      ...(ticketsReady?{tickets:true}:{}),
      ...(memberProfilesReady?{memberProfiles:true}:{}),
      ...(inviteReady&&['owner','admin'].includes(effective.role)?{inviteAdmin:true}:{}),
      ...(managedConfig&&permissions?.managedMail!==false?{managedMail:true}:{})});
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
