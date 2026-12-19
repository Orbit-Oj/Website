export const MANAGED_MAIL_ROUTE='/api/oj/managed-mail';
const maxBytes=4096, bodyLimit=28*1024, messageLimit=100, threadLimit=200;
const minuteLimit=8, dayLimit=100;
const versionPattern=/^[1-9][0-9]{0,7}$/;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const idSyntax=/^[1-9][0-9]{0,15}$/;
const idOK=x=>typeof x==='string'&&idSyntax.test(x)&&Number.isSafeInteger(Number(x));
const isUuid=x=>typeof x==='string'&&uuid.test(x);
const object=x=>x!==null&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype;
const len=e=>new TextEncoder().encode(e);
const toB64=bytes=>btoa(String.fromCharCode(...bytes));
const fromB64=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0));
const secs=()=>Math.floor(Date.now()/1000);
const asIso=s=>new Date(Number(s)*1000).toISOString();
const response=(status,body,more={})=>Response.json(body,{status,headers:{
  'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',
  'Cross-Origin-Resource-Policy':'same-origin',...more
}});
const error=(status,name,more)=>response(status,{error:name},more);
export function managedMailConfig(env) {
  const {ORBIT_MANAGED_MAIL:enabled,ORBIT_MANAGED_MAIL_KEYS:raw,ORBIT_MANAGED_MAIL_KEY_VERSION:current}=env;
  if(enabled!=='enabled'||typeof raw!=='string'||raw.length>2048||typeof current!=='string'||!versionPattern.test(current))return null;
  try {
    const source=JSON.parse(raw);
    if(!object(source)||!Object.hasOwn(source,current))return null;
    const entries=Object.entries(source);
    if(!entries.length||entries.length>16||new Set(entries.map(([,v])=>v)).size!==entries.length)return null;
    const keys=new Map();
    for(const [version,k] of entries){
      if(!versionPattern.test(version)||typeof k!=='string'||!/^[A-Za-z0-9+/]{43}=$/.test(k))return null;
      const bytes=fromB64(k);
      if(bytes.length!==32||toB64(bytes)!==k)return null;
      keys.set(version,bytes);
    }
    return {current,keys};
  }catch{return null;}
}
const live=alias=>`${alias}.active=1 AND ${alias}.role IN ('member','admin','owner') AND
  (${alias}.role<>'member' OR EXISTS(SELECT 1 FROM orbit_v2_enrollment e WHERE e.github_id=${alias}.github_id AND e.state='approved'))`;
const membersOf='SELECT github_id FROM orbit_v2_managed_mail_participants WHERE thread=? ORDER BY github_id';
const containsMember='EXISTS(SELECT 1 FROM orbit_v2_managed_mail_participants p WHERE p.thread=? AND p.github_id=?)';
const sortIds=a=>[...a].sort((a,b)=>Number(a)-Number(b));
const same=(a,b)=>a.length===b.length&&a.every((x,i)=>x===b[i]);
function query(u,verb) {
  if(!u.search)return {thread:null,before:null};
  if(verb!=='GET'||[...u.searchParams.keys()].some(k=>k!=='thread'&&k!=='before')||
      u.searchParams.getAll('thread').length!==1||u.searchParams.getAll('before').length>1)return null;
  const thread=u.searchParams.get('thread'), before=u.searchParams.get('before');
  return isUuid(thread)&&(before===null||idOK(before))?{thread,before:before===null?null:Number(before)}:null;
}
async function requestBody(req){
  if(!/^application\/json(?:\s*;\s*charset\s*=\s*utf-8)?$/i.test(req.headers.get('Content-Type')??''))return {status:415};
  const declared=req.headers.get('Content-Length');
  if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>bodyLimit))return {status:413};
  if(!req.body)return {status:400};
  const reader=req.body.getReader(), chunks=[];
  let length=0;
  try{
    while(true){
      const {done,value}=await reader.read();
      if(done)break;
      length+=value.byteLength;
      if(length>bodyLimit){void reader.cancel().catch(()=>{});return {status:413};}
      chunks.push(value);
    }
    const bytes=new Uint8Array(length);
    let at=0;
    for(const value of chunks){bytes.set(value,at);at+=value.length;}
    return {body:JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))};
  }catch{return {status:400};}
  finally{reader.releaseLock();}
}
function requestShape(body,actor){
  if(!object(body)||Object.keys(body).length!==3||!isUuid(body.id)||
     typeof body.text!=='string'||!body.text.trim()||/[\uD800-\uDFFF]/u.test(body.text)||len(body.text).byteLength>maxBytes)return false;
  if(Object.hasOwn(body,'thread'))return isUuid(body.thread);
  return Object.hasOwn(body,'recipients')&&Array.isArray(body.recipients)&&body.recipients.length>0&&
    body.recipients.length<=7&&body.recipients.every(x=>idOK(x)&&x!==actor)&&new Set(body.recipients).size===body.recipients.length;
}
function makeCrypt(config,origin){
  const imported=new Map(), get=version=>{
    const bytes=config.keys.get(version);
    if(!bytes)throw Error('Managed-mail key version unavailable');
    if(!imported.has(version))imported.set(version,crypto.subtle.importKey('raw',bytes,'AES-GCM',false,['encrypt','decrypt']));
    return imported.get(version);
  };
  const aad=(row,ids)=>len(JSON.stringify(['orbit-managed-mail:v1',origin,row.key_version,row.thread,row.id,String(row.author),Number(row.at),ids]));
  return {
    async seal(row,ids,text){
      const iv=crypto.getRandomValues(new Uint8Array(12));
      const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(row,ids),tagLength:128},await get(row.key_version),len(text));
      return {iv:toB64(iv),ciphertext:toB64(new Uint8Array(cipher))};
    },
    async open(row,ids){
      const iv=fromB64(row.iv);
      if(iv.length!==12||row.ciphertext.length>5484)throw Error('Invalid managed-mail message');
      const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:aad(row,ids),tagLength:128},await get(row.key_version),fromB64(row.ciphertext));
      return new TextDecoder('utf-8',{fatal:true}).decode(plain);
    }
  };
}
export async function serveManagedMail(req,{config,db,origin,session,readRoster,memberPolicy=false}){
  if(!config||!db)return error(404,'not_found');
  const verb=req.method,u=new URL(req.url);
  if(u.pathname!==MANAGED_MAIL_ROUTE)return error(404,'not_found');
  if(verb!=='GET'&&verb!=='POST')return error(405,'method',{Allow:'GET, POST'});
  const requestOrigin=req.headers.get('Origin');
  if(![null,'same-origin'].includes(req.headers.get('Sec-Fetch-Site'))||
      (verb==='POST'?requestOrigin!==origin:requestOrigin!==null&&requestOrigin!==origin))return error(403,'origin');
  const q=query(u,verb);
  if(!q)return error(400,'bad_request');
  const actor=String(session?.github_id??''),hash=session?.session_hash;
  if(!idOK(actor)||typeof hash!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(hash))return error(401,'signed_out');
  const eligible=alias=>live(alias)+(memberPolicy?` AND NOT EXISTS(SELECT 1 FROM orbit_v2_member_permissions p
    WHERE p.github_id=${alias}.github_id AND (p.basic_access=0 OR p.managed_mail=0))`:'');
  const authorization=`SELECT m.github_id FROM orbit_v2_sessions s JOIN orbit_v2_members m ON m.github_id=s.github_id
    WHERE s.session_hash=? AND m.github_id=? AND s.expires>unixepoch() AND ${eligible('m')}`;
  const actorNum=Number(actor);
  const sql=(q,...args)=>db.prepare(q).bind(...args),auth=()=>sql(authorization,hash,actorNum);
  const makeMembership=x=>sql(membersOf,x);
  try{
    const parsed=verb==='POST'?await requestBody(req):null;
    if(parsed?.status)return error(parsed.status,parsed.status===415?'unsupported_media':parsed.status===413?'request_too_large':'bad_request');
    if(parsed&&!requestShape(parsed.body,actor))return error(400,'bad_request');
    // Canonical application membership is refreshed for each request. D1
    // session + enrollment checks below run in the same snapshot as reads and
    // again inside the atomic write, including for owner and administrator.
    const roster=await readRoster();
    const trusted=new Map(roster.members.filter(x=>idOK(x.id)&&x.active!==false&&x.active!==0&&
       /^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/.test(x.login)).map(x=>[x.id,x.login]));
    if(!trusted.has(actor))return error(403,'member_not_active');
    const lookup=x=>sql('SELECT id,updated_at FROM orbit_v2_managed_mail_threads WHERE id=? AND '+containsMember,x,x,actorNum);
    const crypt=makeCrypt(config,origin);
    if(verb==='GET'&&!q.thread){
      const [gate,ts,ds,active]=await db.batch([
        auth(),
        sql(`SELECT t.id,t.updated_at FROM orbit_v2_managed_mail_participants p JOIN orbit_v2_managed_mail_threads t ON t.id=p.thread
          WHERE p.github_id=? ORDER BY t.updated_seq DESC LIMIT ${threadLimit}`,actorNum),
        sql(`SELECT s.thread,s.github_id FROM orbit_v2_managed_mail_participants s WHERE s.thread IN (
          SELECT t.id FROM orbit_v2_managed_mail_participants p JOIN orbit_v2_managed_mail_threads t ON t.id=p.thread
          WHERE p.github_id=? ORDER BY t.updated_seq DESC LIMIT ${threadLimit}) ORDER BY s.github_id`,actorNum),
        sql(`SELECT m.github_id FROM orbit_v2_members m WHERE ${eligible('m')} AND m.github_id IN (SELECT value FROM json_each(?))`,
          JSON.stringify([...trusted.keys()].map(Number)))
      ]);
      if(!gate.results.length)return error(401,'signed_out');
      const grouped=new Map();
      for(const row of ds.results){if(!grouped.has(row.thread))grouped.set(row.thread,[]);grouped.get(row.thread).push(String(row.github_id));}
      return response(200,{threads:ts.results.map(t=>({id:t.id,participantIds:grouped.get(t.id)??[],updatedAt:asIso(t.updated_at)})),
        recipients:active.results.map(r=>String(r.github_id)).filter(id=>id!==actor).map(id=>({id,login:trusted.get(id)}))});
    }
    if(verb==='GET'){
      const [gate,thread,people,rows]=await db.batch([
        auth(),lookup(q.thread),makeMembership(q.thread),
        sql(`SELECT seq,id,thread,author,at,key_version,iv,ciphertext FROM orbit_v2_managed_mail_messages
          WHERE thread=? AND ${containsMember} AND (? IS NULL OR seq<?) ORDER BY seq DESC LIMIT ${messageLimit+1}`,
          q.thread,q.thread,actorNum,q.before,q.before)
      ]);
      if(!gate.results.length)return error(401,'signed_out');
      if(!thread.results.length)return error(404,'not_found');
      const t=thread.results[0], ids=people.results.map(x=>String(x.github_id)), page=rows.results.slice(0,messageLimit);
      const messages=await Promise.all(page.reverse().map(async row=>({id:row.id,by:String(row.author),at:asIso(row.at),text:await crypt.open(row,ids)})));
      return response(200,{thread:{id:t.id,participantIds:ids,updatedAt:asIso(t.updated_at)},messages,
        nextBefore:rows.results.length>messageLimit?String(page[0].seq):null});
    }
    const b=parsed.body, isNew=!Object.hasOwn(b,'thread'), thread=isNew?b.id:b.thread;
    const replay=()=>sql(`SELECT id,thread,author,at,key_version,iv,ciphertext,new_participants FROM orbit_v2_managed_mail_messages
      WHERE id=? AND author=? AND thread=? AND ${containsMember}`,b.id,actorNum,thread,thread,actorNum);
    const [gate,t,people,prior]=await db.batch([auth(),lookup(thread),makeMembership(thread),replay()]);
    if(!gate.results.length)return error(401,'signed_out');
    const ids=isNew?sortIds([actor,...b.recipients]):people.results.map(p=>String(p.github_id));
    if(prior.results.length){
      const row=prior.results[0], stored=people.results.map(p=>String(p.github_id));
      if((row.new_participants!==null)!==isNew||!same(stored,ids)||await crypt.open(row,stored)!==b.text)return error(409,'request_conflict');
      return response(200,{id:b.id,thread});
    }
    if(!isNew&&!t.results.length)return error(404,'not_found');
    if(!ids.every(x=>trusted.has(x)))return error(403,'recipient_not_active');
    const timestamp=secs(), row={id:b.id,thread,author:actorNum,at:timestamp,key_version:config.current};
    const payload=await crypt.seal(row,ids,b.text), idsJson=JSON.stringify(ids.map(Number));
    // One SQLite statement plus its trigger atomically admits the message,
    // applies quotas, creates membership (for a new group), and updates its index.
    const insert=await sql(`INSERT INTO orbit_v2_managed_mail_messages
      (id,thread,author,at,key_version,iv,ciphertext,new_participants)
      SELECT ?,?,?,?,?,?,?,? WHERE EXISTS(${authorization})
        AND NOT EXISTS(SELECT 1 FROM orbit_v2_managed_mail_messages WHERE id=?)
        AND ((?=1 AND NOT EXISTS(SELECT 1 FROM orbit_v2_managed_mail_threads WHERE id=?))
          OR (?=0 AND ${containsMember} AND
            (SELECT COUNT(*) FROM orbit_v2_managed_mail_participants WHERE thread=?)=json_array_length(?)
            AND NOT EXISTS(SELECT 1 FROM json_each(?) j WHERE NOT EXISTS(
              SELECT 1 FROM orbit_v2_managed_mail_participants p WHERE p.thread=? AND p.github_id=j.value))))
        AND (SELECT COUNT(*) FROM orbit_v2_members m WHERE ${eligible('m')} AND m.github_id IN (SELECT value FROM json_each(?)))=json_array_length(?)
        AND (SELECT COUNT(*) FROM orbit_v2_managed_mail_messages WHERE author=? AND at>?)<${minuteLimit}
        AND (SELECT COUNT(*) FROM orbit_v2_managed_mail_messages WHERE author=? AND at>?)<${dayLimit}
      RETURNING id`,
      b.id,thread,actorNum,timestamp,row.key_version,payload.iv,payload.ciphertext,isNew?idsJson:null,hash,actorNum,b.id,
      +isNew,thread,+isNew,thread,actorNum,thread,idsJson,idsJson,thread,idsJson,idsJson,actorNum,timestamp-60,actorNum,timestamp-86400).first();
    if(insert)return response(200,{id:b.id,thread});
    const [again,raced,rates,stillActive]=await db.batch([auth(),replay(),
      sql('SELECT SUM(at>?) AS minute,COUNT(*) AS day FROM orbit_v2_managed_mail_messages WHERE author=? AND at>?',timestamp-60,actorNum,timestamp-86400),
      sql(`SELECT COUNT(*) AS n FROM orbit_v2_members m WHERE ${eligible('m')} AND m.github_id IN (SELECT value FROM json_each(?))`,idsJson)
    ]);
    if(!again.results.length)return error(401,'signed_out');
    if(raced.results.length){
      const saved=raced.results[0], savedIds=isNew?JSON.parse(saved.new_participants??'[]').map(String):ids;
      if((saved.new_participants!==null)===isNew&&same(savedIds,ids)&&await crypt.open(saved,savedIds)===b.text)return response(200,{id:b.id,thread});
      return error(409,'request_conflict');
    }
    if(stillActive.results[0].n!==ids.length)return error(403,'recipient_not_active');
    const limit=rates.results[0];
    if(limit.day>=dayLimit||limit.minute>=minuteLimit)return error(429,'rate_limited',{'Retry-After':limit.day>=dayLimit?'86400':'60'});
    return error(409,'request_conflict');
  }catch{return error(503,'unavailable');}
}
