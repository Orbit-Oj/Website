const identityId=/^[1-9]\d{0,15}$/;
const githubLogin=/^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/;
const tokenDigest=/^[A-Za-z0-9_-]{43}$/;
const maxPending=200, maxApproved=500;
const privileged=new Set(['admin','owner']);
const privateHeaders={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'};
const unix=()=>Math.floor(Date.now()/1000);
const asNumber=id=>typeof id==='string'&&identityId.test(id)&&Number.isSafeInteger(Number(id))?Number(id):null;
const validOwnerSession=s=>asNumber(s?.id)!==null&&typeof s?.hash==='string'&&tokenDigest.test(s.hash);
const finish=(status,value,more={})=>Response.json(value,{status,headers:{...privateHeaders,...more}});
const nope=(status,error,more)=>finish(status,{error},more);
export const ENROLLMENT_ROUTE='/api/oj/enrollment';
export const enrollmentEnabled=env=>env?.ORBIT_OAUTH_ENROLLMENT==='owner-review-v1'&&env.ORBIT_PREVIEW_STORAGE==='d1-durable'&&!!env.DB;

/**
 * Called *only* after the existing OAuth callback obtained this identity from GitHub /user.
 * Caller must never pass URL parameters, form data, or session claims into this function.
 * No pending identity receives a session. Duplicate requests do not move the queue or undo a decision.
 */
export async function observeEnrollment(db,user,now=unix()){
  const {id,login}=user??{};
  if(!Number.isSafeInteger(id)||id<1||typeof login!=='string'||!githubLogin.test(login))throw Error('Invalid verified GitHub user');
  const result=await db.prepare(`INSERT INTO orbit_v2_enrollment(github_id,login,state,requested_at)
    SELECT ?,?,'pending',?
    WHERE NOT EXISTS(SELECT 1 FROM orbit_v2_members WHERE github_id=? AND role IN ('admin','owner'))
      AND ((SELECT count(*) FROM orbit_v2_enrollment WHERE state='pending')<?
        OR EXISTS(SELECT 1 FROM orbit_v2_enrollment WHERE github_id=?))
    ON CONFLICT(github_id) DO UPDATE SET login=excluded.login
      WHERE state IN ('pending','approved') AND login<>excluded.login
    RETURNING state`).bind(id,login,now,id,maxPending,id).first();
  if(result)return result.state;
  const known=await db.prepare('SELECT state FROM orbit_v2_enrollment WHERE github_id=?').bind(id).first();
  return known?.state??'unavailable';
}

/** New D1 roster. Canonical Users rows are only a second factor for an independently seeded site
 * administrator/owner. They are never carried over for ordinary accounts or as prior OJ bindings. */
export async function readFreshSiteRoster(db,canonicalMembers){
  if(!Array.isArray(canonicalMembers))throw Error('Canonical administrative roster unavailable');
  const canonical=new Map();
  for(const row of canonicalMembers){
    if(!privileged.has(row?.role))continue;
    if(asNumber(row?.id)===null||typeof row.login!=='string'||!githubLogin.test(row.login)||canonical.has(row.id))throw Error('Canonical administrative roster invalid');
    canonical.set(row.id,row);
  }
  const {results}=await db.prepare(`SELECT m.github_id,m.role,e.login,e.state
     FROM orbit_v2_members m LEFT JOIN orbit_v2_enrollment e ON m.github_id=e.github_id
     WHERE m.active=1 ORDER BY m.github_id`).all();
  return {members:results.flatMap(row=>{
    const id=String(row.github_id);
    if(asNumber(id)===null)return [];
    if(row.role==='member'){
      return row.state==='approved'&&typeof row.login==='string'&&githubLogin.test(row.login)?[{id,login:row.login,role:'member'}]:[];
    }
    const c=canonical.get(id);
    if(!privileged.has(row.role)||!privileged.has(c?.role)||c.active===false||c.active===0)return [];
    return [{id,login:c.login,role:row.role==='owner'&&c.role==='owner'?'owner':'admin'}];
  })};
}

const activeOwnerSql=`SELECT 1 FROM orbit_v2_sessions s JOIN orbit_v2_members m ON s.github_id=m.github_id
  WHERE s.session_hash=? AND s.github_id=? AND s.expires>? AND m.active=1 AND m.role='owner'`;
export async function canReviewEnrollment({enabled,db,session,authorizeOwner,now=unix()}={}){
  if(enabled!==true||!db||!validOwnerSession(session)||typeof authorizeOwner!=='function')return false;
  const live=await db.prepare(activeOwnerSql).bind(session.hash,asNumber(session.id),now).first();
  return !!live&&(await authorizeOwner(session.id))===true;
}

async function parseDecision(req){
  if(!/^application\/json(?:\s*;\s*charset\s*=\s*utf-8)?$/i.test(req.headers.get('Content-Type')??''))return null;
  const reader=req.body?.getReader();
  if(!reader)return null;
  const bytes=new Uint8Array(512);
  let length=0;
  try{
    while(true){
      const r=await reader.read();
      if(r.done)break;
      if(length+r.value.byteLength>bytes.length){await reader.cancel();return null}
      bytes.set(r.value,length);length+=r.value.byteLength;
    }
    const value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(0,length)));
    if(!value||Object.getPrototypeOf(value)!==Object.prototype||Object.keys(value).length!==2||
       !Object.hasOwn(value,'id')||!Object.hasOwn(value,'action')||
       asNumber(value.id)===null||!['approve','reject','revoke'].includes(value.action))return null;
    return value;
  }catch{return null}
  finally{reader.releaseLock()}
}

export async function serveEnrollment(req,options={}){
  const u=new URL(req.url);
  const {enabled,db,session,origin,authorizeOwner}=options, now=options.now??unix();
  if(enabled!==true||!db||typeof authorizeOwner!=='function'||u.pathname!==ENROLLMENT_ROUTE||u.search)return nope(404,'not_found');
  const method=req.method;
  if(!['GET','POST'].includes(method))return nope(405,'method',{Allow:'GET, POST'});
  const header=req.headers.get('Origin'),site=req.headers.get('Sec-Fetch-Site');
  if(u.protocol!=='https:'||u.origin!==origin||
      ((header!==null||method==='POST')&&header!==origin)||
      (site!==null&&site!=='same-origin'&&!(method==='GET'&&site==='none')))return nope(403,'origin');
  if(!validOwnerSession(session))return nope(401,'signed_out');
  try{
    if(!await canReviewEnrollment({...options,now}))return nope(403,'owner_only');
    const owner=asNumber(session.id);
    if(method==='GET'){
      // Current-session check again in the SELECT; no identities are shown after local revocation.
      const {results}=await db.prepare(`SELECT e.github_id,e.login,e.state,e.requested_at,e.decided_at
        FROM orbit_v2_enrollment e WHERE EXISTS (${activeOwnerSql})
          AND (e.state IN ('pending','approved') OR (e.state IN ('rejected','revoked') AND e.decided_at>?))
        ORDER BY CASE e.state WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END,
          CASE WHEN e.state='pending' THEN e.requested_at ELSE -e.decided_at END, e.github_id LIMIT 750`)
        .bind(session.hash,owner,now,now-30*86400).all();
      return finish(200,{items:results.map(r=>({id:String(r.github_id),login:r.login,state:r.state,requestedAt:r.requested_at,decidedAt:r.decided_at}))});
    }
    const decision=await parseDecision(req);
    if(!decision)return nope(400,'bad_request');
    const target=asNumber(decision.id);
    if(target===owner)return nope(403,'self_decision');
    // Require canonical owner again immediately before taking the decision, after reading the body.
    if(await authorizeOwner(session.id)!==true)return nope(403,'owner_only');
    const approved=decision.action==='approve';
    const prior=decision.action==='revoke'?'approved':'pending';
    const next=approved?'approved':decision.action==='reject'?'rejected':'revoked';
    const row=await db.prepare(`UPDATE orbit_v2_enrollment SET state=?,decided_by=?,decided_at=?
      WHERE github_id=? AND github_id<>? AND state=?
        AND EXISTS (${activeOwnerSql})
        AND NOT EXISTS(SELECT 1 FROM orbit_v2_members WHERE github_id=? AND role IN ('owner','admin'))
        AND (?=0 OR (SELECT count(*) FROM orbit_v2_enrollment WHERE state='approved')<?)
      RETURNING state`).bind(next,owner,now,target,owner,prior,session.hash,owner,now,target,approved?1:0,maxApproved).first();
    if(!row)return nope(409,'state_changed');
    return finish(200,{id:decision.id,state:row.state});
  }catch{return nope(503,'unavailable')}
}
