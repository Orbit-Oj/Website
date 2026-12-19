import {isId, member} from '../../lib/core.mjs';
import {executeOrbitWrite} from './write-service.mjs';

// No generic request gateway. This path is only for the four preview operations.
export const SUBMISSIONS_ROUTE = '/api/oj/submissions';
const ops = new Set(['record','bind','review','unlink']);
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
const shaped=x=>plain(x)&&Object.keys(x).length===3&&['id','op','p'].every(k=>Object.hasOwn(x,k))&&isId(x.id)&&ops.has(x.op)&&plain(x.p);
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
  const row=await env.DB.prepare('SELECT role FROM orbit_v2_members WHERE github_id=? AND active=1').bind(Number(id)).first();
  const role=clamp(s.role,row?.role);
  return role?{id,role}:null;
}
function limitSnapshot(s,actor) {
  if(!s||!Array.isArray(s.roster?.members)) throw Error('preview roster unavailable');
  const list=s.roster.members.filter(m=>m&&m.active!==0&&m.active!==false);
  const caller=list.filter(x=>x.id===actor.id);
  const role=caller.length===1?clamp(actor.role,caller[0].role):null;
  return {...s,roster:{members:list.filter(m=>m.id!==actor.id||role).map(m=>m.id===actor.id?{...m,role}:m)}};
}
export async function previewSubmissionsState(env,session,storage) {
  const actor=await d1Session(env,session);
  if(!actor) return null;
  const snapshot=limitSnapshot(await storage.snapshot('Submissions'),actor);
  if(!plain(snapshot.state)||!plain(snapshot.state.done)||!plain(snapshot.state.records))throw Error('preview state unavailable');
  try {const effective=member(snapshot.roster,actor.id);return {state:snapshot.state,role:effective.role};}catch{return null;}
}
export async function serveSubmissions(req,env,session,makeStorage) {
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
    if(!shaped(p.body))return response(400,{error:'bad_request'});
    if(p.body.op==='review'&&actor.role==='member')return response(403,{error:'not_authorized'});
    const now=Math.floor(Date.now()/1000);
    if(!await allowedBurst(env.DB,actor.id,now)){
      const uses=await env.DB.prepare('SELECT day,day_uses FROM orbit_v2_submissions_limits WHERE github_id=?').bind(Number(actor.id)).first();
      const retry=uses?.day===Math.floor(now/86400)&&uses.day_uses>=100?86400-(now%86400):60-(now%60);
      return response(429,{error:'rate_limited'},{'Retry-After':String(retry)});
    }
    const storage=makeStorage(env);let attemptRole=null;
    const scoped={
      async snapshot(scope) {
        const current=await d1Session(env,session);
        if(!current)return {head:'revoked',state:{done:{}},roster:{members:[]}};
        attemptRole=current.role;
        return limitSnapshot(await storage.snapshot(scope,{request:p.body}),current);
      },
      async compareAndWrite(scope,head,files) {
        // Catch concurrent D1 revocation/demotion before publishing an atomic update.
        const current=await d1Session(env,session);
        if(!current||current.role!==attemptRole)return false;
        return storage.compareAndWrite(scope,head,files);
      },
    };
    const result=await executeOrbitWrite({session:actor,body:{scope:'Submissions',request:p.body},storage:scoped});
    return response(result.status,result.body);
  }catch{return response(503,{error:'unavailable'});}
}
