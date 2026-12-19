import {enrollmentEnabled,canReviewEnrollment} from './enrollment.mjs';

export const MEMBER_PERMISSIONS_ROUTE='/api/oj/member-permissions';
export const memberPermissionsEnabled=env=>env?.ORBIT_MEMBER_PERMISSIONS==='enabled'&&enrollmentEnabled(env)&&env.ORBIT_GATEWAY==='read-only-v1';
const fields={basicAccess:'basic_access',managedMail:'managed_mail',discussionPost:'discussion_post',postTickets:'post_tickets'};
const keys=Object.keys(fields), contractKeys=[...keys,'questionBank'];
const columns=Object.values(fields).join(',');
const idMatch=/^[1-9]\d{0,15}$/;
const isId=x=>typeof x==='string'&&idMatch.test(x)&&Number.isSafeInteger(Number(x));
const exact=(v,w)=>v!==null&&typeof v==='object'&&Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).length===w.length&&w.every(k=>Object.hasOwn(v,k));
const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'};
const send=(status,body,more={})=>Response.json(body,{status,headers:{...headers,...more}});
const err=(status,error,more)=>send(status,{error},more);
const defaultPolicy=()=>({revision:0,specialAdmin:false,permissions:{...Object.fromEntries(keys.map(k=>[k,true])),questionBank:true}});
const normalized=p=>p&&p.revision!==null?{revision:p.revision,specialAdmin:p.special_admin===1,
  permissions:{...Object.fromEntries(Object.entries(fields).map(([k,col])=>[k,p[col]===1])),questionBank:true}}:defaultPolicy();
export const readMemberPolicy=async (db,id)=>normalized(await db.prepare(`SELECT revision,special_admin,${columns}
  FROM orbit_v2_member_permissions WHERE github_id=?`).bind(Number(id)).first());
export async function activeMailPolicyIds(db){
  const rs=await db.prepare(`SELECT CAST(m.github_id AS TEXT) id FROM orbit_v2_members m
    LEFT JOIN orbit_v2_member_permissions p ON p.github_id=m.github_id
    WHERE m.active=1 AND COALESCE(p.basic_access,1)=1 AND COALESCE(p.managed_mail,1)=1`).all();
  return rs.results.map(x=>x.id);
}
const liveOwner=`SELECT 1 FROM orbit_v2_members o JOIN orbit_v2_sessions s ON s.github_id=o.github_id
  WHERE o.github_id=? AND o.role='owner' AND o.active=1 AND s.session_hash=? AND s.expires>?`;
export function overlayMemberRoster(roster,policies){
  return {members:roster.members.flatMap(m=>{
    const policy=policies.get(m.id)??defaultPolicy();
    if(m.role==='owner')return [m];
    if(!policy.permissions.basicAccess)return [];
    return [{...m,role:m.role==='member'&&policy.specialAdmin?'admin':m.role}];
  })};
}
export async function readPolicyMap(db,ownerSession=null){
  const q=`SELECT CAST(github_id AS TEXT) id,revision,special_admin,${columns} FROM orbit_v2_member_permissions`;
  const r=ownerSession?await db.prepare(q+` WHERE EXISTS(${liveOwner})`).bind(...ownerSession).all():await db.prepare(q).all();
  return new Map(r.results.map(row=>[row.id,normalized(row)]));
}

async function parse(req){
  if(!/^application\/json(?:\s*;\s*charset\s*=\s*utf-8)?$/i.test(req.headers.get('Content-Type')??''))return null;
  const reader=req.body?.getReader();
  if(!reader)return null;
  const bytes=new Uint8Array(1024);
  let length=0;
  try{
    while(true){
      const r=await reader.read();
      if(r.done)break;
      if(length+r.value.byteLength>bytes.length){await reader.cancel();return null}
      bytes.set(r.value,length);length+=r.value.byteLength;
    }
    const v=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(0,length)));
    return exact(v,['id','revision','specialAdmin','permissions'])&&isId(v.id)&&Number.isSafeInteger(v.revision)&&v.revision>=0&&
      typeof v.specialAdmin==='boolean'&&exact(v.permissions,contractKeys)&&v.permissions.questionBank===true&&keys.every(k=>typeof v.permissions[k]==='boolean')?v:null;
  }catch{return null}
  finally{reader.releaseLock()}
}

export async function serveMemberPermissions(req,o={}){
  const u=new URL(req.url);
  const {db,enabled,origin,session,readBaseRoster,authorizeOwner}=o;
  if(enabled!==true||!db||typeof readBaseRoster!=='function'||typeof authorizeOwner!=='function'||u.pathname!==MEMBER_PERMISSIONS_ROUTE||u.search)return err(404,'not_found');
  const method=req.method;
  if(!['GET','POST'].includes(method))return err(405,'method',{Allow:'GET, POST'});
  const header=req.headers.get('Origin'),site=req.headers.get('Sec-Fetch-Site');
  if(u.protocol!=='https:'||u.origin!==origin||
      ((header!==null||method==='POST')&&header!==origin)||
      (site!==null&&site!=='same-origin'&&!(method==='GET'&&site==='none')))return err(403,'origin');
  if(!session||!isId(session.id)||typeof session.hash!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(session.hash))return err(401,'signed_out');
  try{
    const owner=Number(session.id), now=Math.floor(Date.now()/1000);
    if(!await canReviewEnrollment({enabled,db,session,authorizeOwner,now}))return err(403,'owner_only');
    const base=await readBaseRoster();
    if(!Array.isArray(base?.members)||base.members.find(x=>x.id===session.id)?.role!=='owner')return err(403,'owner_only');
    const item=(m,policy)=>({id:m.id,login:m.login,role:m.role==='member'&&policy.specialAdmin?'admin':m.role,
      editable:m.role==='member',...policy});
    if(method==='GET'){
      const ownerSession=[owner,session.hash,Math.floor(Date.now()/1000)];
      if(!await db.prepare(liveOwner).bind(...ownerSession).first())return err(403,'owner_only');
      const map=await readPolicyMap(db,ownerSession);
      if(!await db.prepare(liveOwner).bind(...ownerSession).first())return err(403,'owner_only');
      return send(200,{items:base.members.map(m=>item(m,m.role==='member'?map.get(m.id)??defaultPolicy():defaultPolicy()))});
    }
    const v=await parse(req);
    if(!v)return err(400,'bad_request');
    const target=base.members.find(x=>x.id===v.id);
    // Canonically seeded administrators keep their dual-source role. Owner and
    // canonical admin are not editable by this list of local member overrides.
    if(v.id===session.id||target?.role!=='member')return err(403,'protected_member');
    if(await authorizeOwner(session.id)!==true)return err(403,'owner_only');
    const time=Math.floor(Date.now()/1000);
    const statement=`INSERT INTO orbit_v2_member_permissions(github_id,revision,special_admin,${columns},changed_by,changed_at)
      SELECT ?,?+1,?,?,?,?,?,?,? WHERE EXISTS(${liveOwner})
       AND EXISTS(SELECT 1 FROM orbit_v2_members m JOIN orbit_v2_enrollment e ON e.github_id=m.github_id
         WHERE m.github_id=? AND m.role='member' AND m.active=1 AND e.state='approved')
       AND COALESCE((SELECT revision FROM orbit_v2_member_permissions WHERE github_id=?),0)=?
      ON CONFLICT(github_id) DO UPDATE SET revision=excluded.revision,special_admin=excluded.special_admin,
       ${Object.values(fields).map(c=>c+'=excluded.'+c).join(',')},changed_by=excluded.changed_by,changed_at=excluded.changed_at
      WHERE orbit_v2_member_permissions.revision=?
      RETURNING revision,special_admin,${columns}`;
    const n=Number(v.id);
    const updated=await db.prepare(statement).bind(n,v.revision,+v.specialAdmin,...keys.map(k=>+v.permissions[k]),owner,time,
      owner,session.hash,time,n,n,v.revision,v.revision).first();
    if(!updated)return err(409,'state_changed');
    return send(200,item(target,normalized(updated)));
  }catch{return err(503,'unavailable')}
}
