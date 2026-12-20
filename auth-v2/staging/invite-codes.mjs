import {enrollmentEnabled} from './enrollment.mjs';

export const INVITE_ROUTE='/api/oj/invite-codes';
const validId=id=>typeof id==='string'&&/^[1-9]\d{0,15}$/.test(id)&&Number.isSafeInteger(Number(id));
const validUuid=id=>typeof id==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id);
const validHash=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{43}$/.test(v);
const privileged=role=>role==='owner'||role==='admin';
const unix=()=>Math.floor(Date.now()/1000);
const enc=new TextEncoder();
export const validInviteCode=code=>typeof code==='string'&&/^[!-~]{8,64}$/.test(code);
const b64=bytes=>btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
export async function inviteDigest(secret,code){
  if(typeof secret!=='string'||!secret||!validInviteCode(code))throw Error('Invalid invite code');
  const key=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  return b64(new Uint8Array(await crypto.subtle.sign('HMAC',key,enc.encode('orbit-invite-v1\0'+code))));
}
const result=(status,value,extra={})=>Response.json(value,{status,headers:{'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin',...extra}});
const fail=(status,error)=>result(status,{error});
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
export async function invitesReady(env){
  if(!enrollmentEnabled(env)||env.ORBIT_INVITES==='disabled'||!env.GITHUB_CLIENT_SECRET)return false;
  try{
    const r=await env.DB.prepare(`SELECT count(*) AS n FROM sqlite_master WHERE
      (type='table' AND name IN ('orbit_v2_invite_codes','orbit_v2_invite_uses','orbit_v2_invite_flows','orbit_v2_invite_attempts'))
      OR (type='trigger' AND name='orbit_v2_invite_enroll')`).first();
    return r?.n===5;
  }catch{return false}
}
async function boundedText(req,max){
  const reader=req.body?.getReader();if(!reader)return null;
  const chunks=[];let size=0;
  try{
    while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;
      if(size>max){void reader.cancel().catch(()=>{});return null;}chunks.push(value);}
    const bytes=new Uint8Array(size);let pos=0;
    for(const part of chunks){bytes.set(part,pos);pos+=part.byteLength;}
    return new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  }catch{return null}finally{reader.releaseLock()}
}
export async function readInviteStart(req){
  if(!/^application\/x-www-form-urlencoded(?:\s*;.*)?$/i.test(req.headers.get('Content-Type')||''))return null;
  const raw=await boundedText(req,512);if(raw===null)return null;
  const fields=new URLSearchParams(raw);
  if([...fields].length!==1||!fields.has('invite'))return null;
  const code=fields.get('invite');
  return validInviteCode(code)?code:null;
}
function activeManager(alias,memberPolicy){
  return `${alias}.active=1 AND (${alias}.role='owner' OR (${alias}.role='admin'`+
    (memberPolicy?` AND NOT EXISTS(SELECT 1 FROM orbit_v2_member_permissions p WHERE p.github_id=${alias}.github_id AND p.basic_access=0)`:'')+
    ')'+(memberPolicy?` OR (${alias}.role='member' AND EXISTS(
      SELECT 1 FROM orbit_v2_member_permissions p JOIN orbit_v2_enrollment e ON e.github_id=p.github_id
      WHERE p.github_id=${alias}.github_id AND p.special_admin=1 AND p.basic_access=1 AND e.state='approved'))`:'')+')';
}
const managerSession=memberPolicy=>`SELECT m.role FROM orbit_v2_members m JOIN orbit_v2_sessions s ON s.github_id=m.github_id
  WHERE s.session_hash=? AND m.github_id=? AND s.expires>unixepoch() AND ${activeManager('m',memberPolicy)}`;
const codeRow=`SELECT c.id,c.hint,c.max_uses,c.expires_at,c.created_by,c.created_at,c.disabled_at,
  (SELECT count(*) FROM orbit_v2_invite_uses u WHERE u.code_id=c.id) AS used
  FROM orbit_v2_invite_codes c`;
function toRow(row,people,now){
  const remaining=Math.max(0,row.max_uses-row.used);
  return {id:row.id,hint:row.hint,maxUses:row.max_uses,used:row.used,remaining,expiresAt:row.expires_at,
    createdBy:String(row.created_by),createdByLogin:people.get(String(row.created_by))?.login||null,createdAt:row.created_at,
    disabledAt:row.disabled_at,status:row.disabled_at!=null?'disabled':row.expires_at<=now?'expired':remaining===0?'exhausted':
    !privileged(people.get(String(row.created_by))?.role)?'issuer_inactive':'active'};
}
export async function serveInviteCodes(req,{db,origin,session,readRoster,memberPolicy=false,secret}){
  const u=new URL(req.url),verb=req.method;
  if(u.pathname!==INVITE_ROUTE||u.search)return fail(404,'not_found');
  if(!['GET','POST'].includes(verb))return result(405,{error:'method'},{Allow:'GET, POST'});
  const site=req.headers.get('Sec-Fetch-Site'),header=req.headers.get('Origin');
  if(u.origin!==origin||![null,'same-origin','none'].includes(site)||(verb==='POST'?header!==origin:![null,origin].includes(header)))return fail(403,'origin');
  const actor=String(session?.github_id??''),hash=session?.session_hash;
  if(!validId(actor)||!validHash(hash))return fail(401,'signed_out');
  if(!privileged(session?.role))return fail(403,'manager_only');
  let input;
  if(verb==='POST'){
    if(!/^application\/json(?:\s*;.*)?$/i.test(req.headers.get('Content-Type')||''))return fail(415,'unsupported_media');
    const raw=await boundedText(req,2048);
    try{input=JSON.parse(raw??'')}catch{return fail(400,'bad_request')}
    if(input?.actor!==actor)return fail(403,'identity_changed');
    if(input.op==='create'){
      if(!exact(input,['actor','op','code','maxUses','expiresAt'])||!validInviteCode(input.code)||
        !Number.isSafeInteger(input.maxUses)||input.maxUses<1||input.maxUses>500||
        !Number.isSafeInteger(input.expiresAt)||input.expiresAt<=unix()||input.expiresAt>unix()+366*86400)return fail(400,'invalid_invite');
    }else if(input.op==='disable'){
      if(!exact(input,['actor','op','id'])||!validUuid(input.id))return fail(400,'bad_request');
    }else return fail(400,'bad_request');
  }
  const roster=await readRoster(),people=new Map(roster.members.map(x=>[x.id,x]));
  if(!privileged(people.get(actor)?.role))return fail(403,'manager_only');
  const owner=session.role==='owner'&&people.get(actor).role==='owner';
  const sql=(q,...args)=>db.prepare(q).bind(...args),gate=managerSession(memberPolicy),args=[hash,Number(actor)];
  const auth=await sql(gate,...args).first();
  if(!auth)return fail(403,'manager_only');
  const all=owner&&auth.role==='owner',now=unix();
  if(verb==='GET'){
    const rows=await sql(codeRow+` WHERE EXISTS(${gate}) AND (?=1 AND EXISTS(SELECT 1 FROM orbit_v2_members WHERE github_id=? AND role='owner' AND active=1) OR c.created_by=?)
      ORDER BY c.created_at DESC,c.id LIMIT 1000`,...args,all?1:0,Number(actor),Number(actor)).all();
    return result(200,{items:rows.results.map(row=>toRow(row,people,now))});
  }
  if(input.op==='disable'){
    const row=await sql(`UPDATE orbit_v2_invite_codes SET disabled_at=?,disabled_by=?
      WHERE id=? AND disabled_at IS NULL AND EXISTS(${gate}) AND
      (created_by=? OR (?=1 AND EXISTS(SELECT 1 FROM orbit_v2_members WHERE github_id=? AND role='owner' AND active=1)))
      RETURNING id`,now,Number(actor),input.id,...args,Number(actor),all?1:0,Number(actor)).first();
    return row?result(200,{id:row.id,disabled:true}):fail(409,'state_changed');
  }
  const digest=await inviteDigest(secret,input.code),id=crypto.randomUUID();
  // Code uniqueness, live role, and quota are all evaluated inside the write.
  const row=await sql(`INSERT INTO orbit_v2_invite_codes(id,code_digest,hint,max_uses,expires_at,created_by,created_at)
    SELECT ?,?,?,?,?,?,? WHERE EXISTS(${gate}) AND
      (SELECT count(*) FROM orbit_v2_invite_codes WHERE created_by=? AND disabled_at IS NULL AND expires_at>?)<50
      ON CONFLICT(code_digest) DO NOTHING RETURNING id`,
    id,digest,input.code.slice(-4),input.maxUses,input.expiresAt,Number(actor),now,...args,Number(actor),now).first();
  return row?result(201,{id:row.id}):fail(409,'duplicate_or_limit');
}

/** Called only for the GitHub /user identity obtained by the verified OAuth
 * callback. A single guarded INSERT + trigger enrolls the member and consumes
 * one slot. Rejected/revoked accounts never regain access with a code. */
export async function redeemInvite({db,codeDigest,user,readRoster,memberPolicy=false,now=unix()}){
  if(!validHash(codeDigest)||!Number.isSafeInteger(user?.id)||user.id<1||typeof user.login!=='string'||!/^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/.test(user.login))return 'invalid';
  const id=user.id,sql=(q,...args)=>db.prepare(q).bind(...args);
  const approved=await sql(`SELECT e.state,m.active FROM orbit_v2_enrollment e JOIN orbit_v2_members m ON m.github_id=e.github_id
    WHERE e.github_id=? AND e.state='approved' AND m.active=1`,id).first();
  if(approved)return 'already_approved';
  const win=Math.floor(now/900);
  const quota=await sql(`INSERT INTO orbit_v2_invite_attempts VALUES(?,?,1)
    ON CONFLICT(github_id) DO UPDATE SET win=excluded.win,count=CASE WHEN win=excluded.win THEN count+1 ELSE 1 END
    WHERE win<>excluded.win OR count<5 RETURNING github_id`,id,win).first();
  if(!quota)return 'rate_limited';
  const code=await sql("SELECT created_by FROM orbit_v2_invite_codes WHERE code_digest=?",codeDigest).first();
  if(!code)return 'invalid';
  const roster=await readRoster(),creator=roster.members.find(m=>m.id===String(code.created_by));
  if(!privileged(creator?.role))return 'invalid';
  const row=await sql(`INSERT INTO orbit_v2_invite_uses(code_id,github_id,login,redeemed_at)
    SELECT c.id,?,?,? FROM orbit_v2_invite_codes c JOIN orbit_v2_members m ON m.github_id=c.created_by
    WHERE c.code_digest=? AND c.created_by=? AND c.created_by<>? AND c.disabled_at IS NULL AND c.expires_at>?
      AND ${activeManager('m',memberPolicy)}
      AND (SELECT count(*) FROM orbit_v2_invite_uses WHERE code_id=c.id)<c.max_uses
      AND NOT EXISTS(SELECT 1 FROM orbit_v2_enrollment WHERE github_id=? AND state<>'pending')
      AND NOT EXISTS(SELECT 1 FROM orbit_v2_members WHERE github_id=? AND (role<>'member' OR active=0))
      AND (SELECT count(*) FROM orbit_v2_enrollment WHERE state='approved')<500
      ON CONFLICT(github_id) DO NOTHING RETURNING code_id`,
    id,user.login,now,codeDigest,code.created_by,id,now,id,id).first();
  if(row)return 'approved';
  const concurrent=await sql(`SELECT e.state FROM orbit_v2_enrollment e JOIN orbit_v2_members m ON m.github_id=e.github_id WHERE e.github_id=? AND e.state='approved' AND m.active=1`,id).first();
  return concurrent?'already_approved':'invalid';
}
