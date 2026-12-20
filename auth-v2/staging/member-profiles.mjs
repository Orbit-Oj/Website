// Member profiles are independent of submissions/mail revisions. Store only explicitly
// shared profile metadata in a reserved live_files namespace; old workers ignore it.
export const MEMBER_PROFILE_ROUTE='/api/oj/member-profile';
const keys=['bio','favorites','problemStats','bindings'];
const visibleDefaults=()=>Object.fromEntries(keys.map(k=>[k,true]));
const emptyProfile=()=>({bio:'',visibility:visibleDefaults(),favorites:[],markedDone:[]});
const idOK=x=>typeof x==='string'&&/^[1-9]\d{0,15}$/.test(x)&&Number.isSafeInteger(Number(x));
const taskOK=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(x);
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const exact=(x,list)=>object(x)&&Object.keys(x).length===list.length&&list.every(k=>Object.hasOwn(x,k));
const response=(status,body,extra={})=>new Response(JSON.stringify(body),{status,headers:{
  'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store',
  'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',...extra}});
const error=(status,code)=>response(status,{error:code});
const path=id=>'member-profile/'+id+'.json';
const listOK=x=>Array.isArray(x)&&x.length<=4000&&x.every(taskOK)&&new Set(x.map(v=>v.toLowerCase())).size===x.length;
const visibilityOK=x=>exact(x,keys)&&keys.every(k=>typeof x[k]==='boolean');
const bioOK=x=>typeof x==='string'&&x.length<=200&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\uD800-\uDFFF]/u.test(x);
function parse(raw){
  if(raw==null)return emptyProfile();
  const v=JSON.parse(raw);
  if(!exact(v,['bio','visibility','favorites','markedDone'])||!visibilityOK(v.visibility)||!bioOK(v.bio)||!listOK(v.favorites)||!listOK(v.markedDone))throw Error('Invalid stored profile');
  return v;
}
async function body(req){
  if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get('Content-Type')||''))return null;
  const reader=req.body?.getReader();
  if(!reader)return null;
  let length=0,parts=[];
  try{
    while(true){
      const {done,value}=await reader.read();
      if(done)break;
      length+=value.byteLength;
      if(length>65536){void reader.cancel().catch(()=>{});return null;}
      parts.push(value);
    }
    const bytes=new Uint8Array(length);let pos=0;
    for(const p of parts){bytes.set(p,pos);pos+=p.byteLength;}
    return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
  }catch{return null;}finally{reader.releaseLock();}
}
function validPatch(p){
  if(!object(p))return false;
  if(p.op==='bio')return exact(p,['op','bio'])&&bioOK(p.bio);
  if(p.op==='privacy')return exact(p,['op','visibility'])&&visibilityOK(p.visibility);
  return p.op==='progress'&&exact(p,['op','changes'])&&Array.isArray(p.changes)&&p.changes.length>=1&&p.changes.length<=200&&
    p.changes.every(c=>exact(c,['kind','id','enabled'])&&['favorites','markedDone'].includes(c.kind)&&taskOK(c.id)&&typeof c.enabled==='boolean');
}
function patch(old,p){
  if(p.op==='bio')return {...old,bio:p.bio.trim()};
  if(p.op==='privacy')return {...old,visibility:p.visibility};
  const next={...old};
  for(const kind of ['favorites','markedDone']){
    const values=new Map(old[kind].map(id=>[id.toLowerCase(),id]));
    for(const c of p.changes.filter(x=>x.kind===kind)){
      if(c.enabled)values.set(c.id.toLowerCase(),c.id);else values.delete(c.id.toLowerCase());
    }
    next[kind]=[...values.values()];
  }
  return next;
}
export async function serveMemberProfile(req,{db,origin,session,readRoster,memberPolicy=false}){
  const u=new URL(req.url),verb=req.method;
  if(!['GET','POST'].includes(verb))return response(405,{error:'method'},{Allow:'GET, POST'});
  if(![null,'same-origin'].includes(req.headers.get('Sec-Fetch-Site'))||
    (verb==='POST'?req.headers.get('Origin')!==origin:![null,origin].includes(req.headers.get('Origin'))))return error(403,'origin');
  const actor=String(session?.github_id??''),hash=session?.session_hash;
  if(!idOK(actor)||typeof hash!=='string')return error(401,'signed_out');
  const qs=[...u.searchParams],own=qs.length===0||qs.length===1&&qs[0][0]==='self',target=own?actor:u.searchParams.get('id');
  if(verb==='POST'&&qs.length||!own&&(qs.length!==1||qs[0][0]!=='id'||!idOK(target)))return error(400,'bad_request');
  if(qs.length&&own&&qs[0][1]!==actor)return error(403,'identity_changed');
  const rawInput=verb==='POST'?await body(req):null;
  if(verb==='POST'&&(!object(rawInput)||rawInput.actor!==actor))return error(403,'identity_changed');
  const {actor:expectedActor,...input}=rawInput??{};
  if(verb==='POST'&&!validPatch(input))return error(400,'bad_request');
  const roster=await readRoster();
  const people=new Map(roster.members.map(x=>[x.id,x]));
  if(!people.has(actor))return error(403,'member_not_active');
  const person=people.get(target);
  if(!person)return error(404,'member_not_found');
  const eligible=a=>`${a}.active=1 AND (${a}.role IN ('owner','admin') OR EXISTS(
    SELECT 1 FROM orbit_v2_enrollment e WHERE e.github_id=${a}.github_id AND e.state='approved'))`+
    (memberPolicy?` AND (${a}.role='owner' OR NOT EXISTS(SELECT 1 FROM orbit_v2_member_permissions p WHERE p.github_id=${a}.github_id AND p.basic_access=0))`:'');
  const authorization=`SELECT m.role FROM orbit_v2_sessions s JOIN orbit_v2_members m ON m.github_id=s.github_id
    WHERE s.session_hash=? AND m.github_id=? AND s.expires>unixepoch() AND ${eligible('m')}`;
  const targetGate=`SELECT 1 FROM orbit_v2_members m WHERE m.github_id=? AND ${eligible('m')}`;
  const sql=(q,...args)=>db.prepare(q).bind(...args),auth=()=>sql(authorization,hash,Number(actor));
  const read=()=>sql("SELECT data FROM orbit_v2_live_files WHERE scope='Submissions' AND path=?",path(target));
  if(verb==='POST'){
    for(let i=0;i<4;i++){
      const [gate,old]=await db.batch([auth(),read()]);
      if(!gate.results.length)return error(401,'signed_out');
      const raw=old.results[0]?.data??null,next=patch(parse(raw),input),encoded=JSON.stringify(next);
      if(!listOK(next.favorites)||!listOK(next.markedDone)||new TextEncoder().encode(encoded).length>120000)return error(413,'profile_too_large');
      // CAS compares the exact old metadata. Separate bio, privacy and favorite updates
      // cannot overwrite each other, even from different devices.
      const saved=await sql(`INSERT INTO orbit_v2_live_files(scope,path,data)
        SELECT 'Submissions',?,? WHERE EXISTS(${authorization}) AND
        (SELECT data FROM orbit_v2_live_files WHERE scope='Submissions' AND path=?) IS ?
        ON CONFLICT(scope,path) DO UPDATE SET data=excluded.data RETURNING data`,
        path(actor),encoded,hash,Number(actor),path(actor),raw).first();
      if(saved)return response(200,{memberId:actor,profile:next});
    }
    return error(409,'profile_changed');
  }
  if(own){
    const [gate,stored]=await db.batch([auth(),read()]);
    if(!gate.results.length)return error(401,'signed_out');
    return response(200,{memberId:actor,profile:parse(stored.results[0]?.data)});
  }
  // Aggregate only approved current bindings and the member's own Orbit records.
  // Never return the records themselves, record IDs, drafts or unapproved bindings.
  const bindings=`SELECT json_extract(payload,'$.oj') oj,json_extract(payload,'$.handle') handle
    FROM orbit_v2_live_items WHERE scope='Submissions' AND kind='bindings'
    AND key IN (SELECT ? || ':' || value FROM json_each('["cf","at","lg","ybt"]'))
    AND json_extract(payload,'$.status')='approved' AND json_extract(payload,'$.by')=?
    AND (json_extract(payload,'$.oj')<>'ybt' OR json_extract(payload,'$.ownershipVerified')=1)`;
  const cte=`WITH bound AS (${bindings}),
    mine AS (
      SELECT json_extract(payload,'$.oj') oj,json_extract(payload,'$.task') task,json_extract(payload,'$.result') result
      FROM orbit_v2_live_items r WHERE r.scope='Submissions' AND r.kind='records' AND
      ((json_extract(payload,'$.oj')='orbit' AND json_extract(payload,'$.by')=?) OR EXISTS(
        SELECT 1 FROM bound b WHERE b.oj=json_extract(r.payload,'$.oj') AND lower(b.handle)=lower(json_extract(r.payload,'$.handle'))))
    ), verified AS (
      SELECT oj,task FROM mine WHERE result='AC'
      UNION SELECT 'lg',v.value FROM orbit_v2_live_items i JOIN json_each(i.payload,'$.passed') v
      WHERE i.scope='Submissions' AND i.kind='practice' AND i.key=? AND
      EXISTS(SELECT 1 FROM bound b WHERE b.oj='lg' AND b.handle=json_extract(i.payload,'$.handle'))
    ), normalized AS (
      SELECT oj,lower(replace(replace(replace(task,'_',''),'-',''),'.','')) task FROM verified WHERE task IS NOT NULL
    ), completed AS (
      SELECT task FROM normalized UNION
      SELECT lower(replace(replace(replace(v.value,'_',''),'-',''),'.','')) FROM orbit_v2_live_files f JOIN json_each(f.data,'$.markedDone') v
      WHERE f.scope='Submissions' AND f.path=?
    )`;
  const [gate,exists,stored,bound,totals,platforms]=await db.batch([
    auth(),sql(targetGate,Number(target)),read(),sql(bindings,target,target),
    sql(cte+" SELECT (SELECT count(*) FROM mine) submissions,(SELECT count(DISTINCT task) FROM normalized) accepted,(SELECT count(*) FROM completed) completed",target,target,target,target+':lg',path(target)),
    sql(cte+" SELECT oj,count(DISTINCT task) accepted FROM normalized GROUP BY oj",target,target,target,target+':lg',path(target))
  ]);
  if(!gate.results.length)return error(401,'signed_out');
  if(!exists.results.length)return error(404,'member_not_found');
  const p=parse(stored.results[0]?.data),v=p.visibility;
  // Only the canonical, currently active site owner can inspect hidden
  // profile fields. A special administrator, API flag, or stale owner
  // session cannot bypass the member's visibility settings.
  const ownerInspection=actor!==target&&session.role==='owner'&&people.get(actor)?.role==='owner'&&gate.results[0]?.role==='owner';
  const canSee=key=>v[key]||ownerInspection;
  return response(200,{member:{id:target,login:person.login,role:person.role},
    ...(ownerInspection?{ownerInspection:true,hiddenFields:keys.filter(k=>!v[k])}:{}),
    ...(canSee('bio')?{bio:p.bio}:{}),...(canSee('favorites')?{favorites:p.favorites}:{}),
    ...(canSee('problemStats')?{stats:{...totals.results[0],platforms:platforms.results}}:{}),
    ...(canSee('bindings')?{bindings:bound.results.map(x=>({oj:x.oj,handle:x.handle}))}:{})});
}
