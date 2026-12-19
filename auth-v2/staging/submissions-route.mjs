import {isId, member} from '../../lib/core.mjs';
import {memberPermissionsEnabled} from './member-permissions.mjs';
import {executeOrbitWrite} from './write-service.mjs';
import {approvedOwnCf,cfImportEnabled,fetchCfPractice,reserveCfImport,validCfCursor} from './cf-practice.mjs';

// No generic request gateway. This path is only for named Orbit operations.
export const SUBMISSIONS_ROUTE = '/api/oj/submissions';
const ops = new Set(['record','bind','review','unlink','sync']);
const communityOps=new Set(['topic','reply','lockTopic']);
const allowedOperation=(v,inPolicyMode)=>ops.has(v)||(inPolicyMode&&communityOps.has(v));
const canDo=(actor,op)=>!communityOps.has(op)||actor.discuss;
const order=['member','admin','owner'];
const limit=48*1024;
const oHeaders={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'};
const response=(n,body,headers={})=>Response.json(body,{status:n,headers:{...oHeaders,...headers}});
export const submissionsEnabled = env => env.ORBIT_GATEWAY==='read-only-v1'&&env.ORBIT_PREVIEW_ASSET==='enabled'&&env.ORBIT_SUBMISSIONS_WRITE==='enabled';

async function parsed(req) {
  const declared=req.headers.get('Content-Length');
  if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>limit)) return {status:413};
  if(!req.body) return {status:400};
  const reader=req.body.getReader(), chunks=[];let size=0;
  try {
    for(;;) {
      const {done,value}=await reader.read();if(done)break;
      size+=value.length;
      if(size>limit){await reader.cancel();return {status:413};}
      chunks.push(value);
    }
    let at=0;const bytes=new Uint8Array(size);
    for(const c of chunks){bytes.set(c,at);at+=c.length;}
    return {body:JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))};
  } catch{return {status:400};} finally{reader.releaseLock();}
}
const plain=x=>x!==null&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype;
const shaped=(x,policyMode)=>plain(x)&&Object.keys(x).length===3&&['id','op','p'].every(k=>Object.hasOwn(x,k))&&isId(x.id)&&allowedOperation(x.op,policyMode)&&plain(x.p);
async function allowedBurst(db,actor,now) {
  const minute=Math.floor(now/60),day=Math.floor(now/86400);
  return db.prepare(`INSERT INTO orbit_v2_submissions_limits(github_id,minute,minute_uses,day,day_uses) VALUES (?, ?, 1, ?, 1)
    ON CONFLICT(github_id) DO UPDATE SET
    minute_uses=CASE WHEN minute=excluded.minute THEN minute_uses+1 ELSE 1 END,
    day_uses=CASE WHEN day=excluded.day THEN day_uses+1 ELSE 1 END,
    minute=excluded.minute, day=excluded.day
    WHERE (minute<>excluded.minute OR minute_uses<6) AND (day<>excluded.day OR day_uses<100)
    RETURNING github_id`).bind(Number(actor),minute,day).first();
}
function clamp(a,b){return order.includes(a)&&order.includes(b)?order[Math.min(order.indexOf(a),order.indexOf(b))]:null;}
async function d1Session(env,s) {
  const id=String(s?.github_id??'');
  if(!(s&&/^[1-9]\d{0,15}$/.test(id)&&Number.isSafeInteger(Number(id))))return null;
  const mode=memberPermissionsEnabled(env);
  const statement=mode?`SELECT CASE WHEN m.role='member' AND p.special_admin=1 AND e.state='approved' THEN 'admin' ELSE m.role END AS role,
      COALESCE(p.discussion_post,1) discuss
    FROM orbit_v2_members m JOIN orbit_v2_sessions s ON s.github_id=m.github_id
    LEFT JOIN orbit_v2_member_permissions p ON p.github_id=m.github_id LEFT JOIN orbit_v2_enrollment e ON e.github_id=m.github_id
    WHERE m.github_id=? AND m.active=1 AND COALESCE(p.basic_access,1)=1 AND s.session_hash=? AND s.expires>unixepoch()`:
    'SELECT role,1 AS discuss FROM orbit_v2_members WHERE github_id=? AND active=1';
  const values=mode?[Number(id),s.session_hash]:[Number(id)];
  const row=await env.DB.prepare(statement).bind(...values).first();
  const role=clamp(s.role,row?.role);
  return role?{id,role,discuss:row.discuss===1}:null;
}
function limitSnapshot(s,actor) {
  if(!s||!Array.isArray(s.roster?.members)) throw Error('preview roster unavailable');
  const list=s.roster.members.filter(m=>m&&m.active!==0&&m.active!==false);
  const caller=list.filter(x=>x.id===actor.id);
  const role=caller.length===1?clamp(actor.role,caller[0].role):null;
  return {...s,roster:{members:list.filter(m=>m.id!==actor.id||role).map(m=>m.id===actor.id?{...m,role}:m)}};
}
export async function previewSubmissionsState(env,session,storage,intent) {
  const actor=await d1Session(env,session);
  if(!actor) return null;
  const snapshot=limitSnapshot(await storage.snapshot('Submissions',intent),actor);
  if(!plain(snapshot.state)||!plain(snapshot.state.done)||!plain(snapshot.state.records))throw Error('preview state unavailable');
  try {const effective=member(snapshot.roster,actor.id);return {state:snapshot.state,role:effective.role};}catch{return null;}
}
export async function serveSubmissions(req,env,session,makeStorage,{cfFetcher=fetch}={}) {
  const u=new URL(req.url);
  if(!submissionsEnabled(env)||u.pathname!==SUBMISSIONS_ROUTE||u.search) return response(404,{error:'not_found'});
  if(req.method!=='POST') return response(405,{error:'method'},{Allow:'POST'});
  if(req.headers.get('Origin')!==env.APP_ORIGIN||!['same-origin',null].includes(req.headers.get('Sec-Fetch-Site'))) return response(403,{error:'origin'});
  if(!/^application\/json(?:\s*;\s*charset\s*=\s*utf-8)?$/i.test(req.headers.get('Content-Type')??'')) return response(415,{error:'unsupported_media'});
  try {
    const actor=await d1Session(env,session);
    if(!actor) return response(401,{error:'signed_out'});
    const p=await parsed(req);
    if(p.status===413)return response(413,{error:'request_too_large'});
    if(!shaped(p.body,memberPermissionsEnabled(env)))return response(400,{error:'bad_request'});
    const request=p.body, cf=request.op==='sync';
    if(cf&&!cfImportEnabled(env))return response(404,{error:'not_found'});
    if(cf&&(Object.keys(request.p).length!==2||request.p.oj!=='cf'||!validCfCursor(request.p.cursor)))return response(400,{error:'bad_request'});
    if(!canDo(actor,p.body.op)||(['review','lockTopic'].includes(p.body.op)&&actor.role==='member'))return response(403,{error:'not_authorized'});
    const now=Math.floor(Date.now()/1000);
    if(!await allowedBurst(env.DB,actor.id,now)){
      const uses=await env.DB.prepare('SELECT day,day_uses FROM orbit_v2_submissions_limits WHERE github_id=?').bind(Number(actor.id)).first();
      const retry=uses?.day===Math.floor(now/86400)&&uses.day_uses>=100?86400-(now%86400):60-(now%60);
      return response(429,{error:'rate_limited'},{'Retry-After':String(retry)});
    }
    const storage=makeStorage(env);let attemptRole=null, selection=null, fetched=null, failure=null;
    function stop(status,error,retry) {
      failure={status,error,retry};throw Error('CF import gate');
    }
    function trusted(s,id) {
      try{member(s.roster,id);}catch{stop(403,'not_a_member');}
      const binding=approvedOwnCf(s.state,id);
      if(!binding||!isId(binding.id))stop(403,'cf_binding_required');
      if(selection&&(selection.id!==binding.id||selection.handle!==binding.handle))stop(409,'state_changed');
      return binding;
    }
    const scoped={
      async snapshot(scope) {
        const current=await d1Session(env,session);
        if(!current||!canDo(current,p.body.op))return {head:'revoked',state:{done:{}},roster:{members:[]}};
        attemptRole=current.role;
        const first=limitSnapshot(await storage.snapshot(scope,{request}),current);
        if(!cf||Object.hasOwn(first.state.done,request.id))return first;
        const b=trusted(first,current.id), cursor=request.p.cursor;
        if(cursor!==0&&first.state.sync['cf:'+b.handle.toLowerCase()]?.next!==cursor)stop(409,'cf_cursor_changed');
        if(!fetched){
          selection={id:b.id,handle:b.handle};
          const budget=await reserveCfImport(env.DB,current.id);
          if(!budget.allowed)stop(429,'rate_limited',budget.retryAfter);
          try {fetched=await fetchCfPractice(b.handle,cursor,cfFetcher);}
          catch(e){if(e?.code==='rate_limited')stop(429,'rate_limited',30);stop(502,'cf_unavailable');}
        }
        // Now read just the submission IDs from the trusted CF response; take a fresh pinned revision
        // that checks all ownership inputs again, never replay a cached response against a changed binding.
        const fresh=limitSnapshot(await storage.snapshot(scope,{request,cfIds:fetched.rows.map(r=>r.rid)}),current);
        const updated=trusted(fresh,current.id);
        if(!Object.hasOwn(fresh.state.done,request.id)&&cursor!==0&&fresh.state.sync['cf:'+updated.handle.toLowerCase()]?.next!==cursor)stop(409,'cf_cursor_changed');
        return fresh;
      },
      async compareAndWrite(scope,head,files) {
        const current=await d1Session(env,session);
        if(!current||!canDo(current,p.body.op)||current.role!==attemptRole)return false;
        return storage.compareAndWrite(scope,head,files);
      },
    };
    const result=await executeOrbitWrite({session:actor,body:{scope:'Submissions',request},storage:scoped,
      fetchRows:cf?(oj,handle,cursor)=>{
        if(oj!=='cf'||handle!==selection?.handle||cursor!==request.p.cursor||!fetched)throw Error('CF result not authorized');
        return fetched;
      }:undefined});
    if(failure)return response(failure.status,{error:failure.error},failure.retry?{'Retry-After':String(failure.retry)}:{});
    return response(result.status,result.body);
  }catch{return response(503,{error:'unavailable'});}
}
