import {applyRequest,hash,isId,member,normalize,request} from '../../lib/core.mjs';

export const YBT_RESULTS_ROUTE='/api/oj/ybt-results';
// Uses existing clean D1 tables; no new migration or provider credentials.
export const ybtResultsEnabled=env=>env.ORBIT_PREVIEW_STORAGE==='d1-durable'&&env.ORBIT_YBT_RESULT_SYNC!=='disabled';
const uid=h=>typeof h==='string'&&/^Uid[1-9]\d{0,14}$/.test(h);
export const validYbtCursor=c=>Number.isSafeInteger(c)&&c>=0&&c<=19980&&c%20===0;
export function approvedOwnYbt(state,actor){
  const b=state?.bindings?.[actor+':ybt'];
  return b?.by===actor&&b.oj==='ybt'&&b.status==='approved'&&b.ownershipVerified===true&&isId(b.id)&&uid(b.handle)?b:null;
}
export const ybtSessionKey=(actor,rid)=>'ybt-'+actor+'-'+rid;
const resultSet=new Set(['通过','未通过','编译错误','运行错误','时间超限','内存超限','输出超限','格式错误','系统错误','答案错误','等待评测','评测中','正在评测','排队中','部分正确']);
const response=(n,body,headers={})=>Response.json(body,{status:n,headers:{'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',...headers}});
const plain=x=>x!==null&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype;
async function body(req){
  const limit=256*1024;
  if(!req.body||Number(req.headers.get('Content-Length'))>limit)throw Error('Oversized');
  const data=new Uint8Array(limit),reader=req.body.getReader();let n=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;if(n+value.length>limit){await reader.cancel();throw Error('Oversized');}data.set(value,n);n+=value.length;}}
  finally{reader.releaseLock();}
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(data.subarray(0,n)));
}
export function validateYbtSessionPage(q,now=Date.now()){
  if(!plain(q)||Object.keys(q).length!==5||!isId(q.id)||!uid(q.handle)||!validYbtCursor(q.cursor)||
    !(q.next===null||q.next===q.cursor+20&&validYbtCursor(q.next))||!Array.isArray(q.rows)||q.rows.length>20||
    q.next!==null&&!q.rows.length)throw Error('Bad request');
  const ids=new Set(),rows=[];
  for(const row of q.rows){
    if(!plain(row)||row.uid!==q.handle||typeof row.rid!=='string'||!/^[1-9]\d{0,17}$/.test(row.rid)||ids.has(row.rid)||
      typeof row.task!=='string'||!/^[1-9]\d{0,9}$/.test(row.task)||!resultSet.has(row.result)||
      !/^[a-z0-9+.#() /_-]{1,32}$/i.test(row.language??'')||typeof row.time!=='string'||!row.time.endsWith('+08:00')||
      Date.parse(row.time)>now+300000)throw Error('Bad row');
    const {uid:unused,...entry}=row;
    // Reject extra fields, source, arbitrary labels and malformed point metadata.
    normalize('ybt',q.handle,entry);
    ids.add(row.rid);rows.push(entry);
  }
  return rows;
}
// Untrusted local browser metadata cannot be attested by our server without
// moving the user's original-site session off device. It is intentionally
// isolated by actor in storage and is not eligible for competition rankings.
export async function serveYbtResults(req,env,session,storage,clock=Date.now){
  const u=new URL(req.url);
  if(!ybtResultsEnabled(env)||u.pathname!==YBT_RESULTS_ROUTE||u.search)return response(404,{error:'not_found'});
  if(req.method!=='POST')return response(405,{error:'method'},{Allow:'POST'});
  if(req.headers.get('Origin')!==env.APP_ORIGIN||!['same-origin',null].includes(req.headers.get('Sec-Fetch-Site')))return response(403,{error:'origin'});
  if(!/^application\/json(?:\s*;\s*charset\s*=\s*utf-8)?$/i.test(req.headers.get('Content-Type')??''))return response(415,{error:'content_type'});
  const actor=String(session?.github_id??'');
  if(!/^[1-9]\d{0,15}$/.test(actor))return response(401,{error:'signed_out'});
  let q,rows;try{q=await body(req);rows=validateYbtSessionPage(q,clock());}catch{return response(400,{error:'bad_request'});}
  try{
    for(let i=0;i<3;i++){
      const s=await storage.snapshot('Submissions',{ybtResult:q.id,ybtIds:rows.map(r=>r.rid)});
      member(s.roster,actor);
      const b=approvedOwnYbt(s.state,actor);
      if(!b||b.handle!==q.handle)return response(403,{error:'bind_first'});
      const fingerprint=await hash(JSON.stringify([b.id,b.handle,q.cursor,q.next,rows]));
      const old=s.state.done[q.id];
      if(old)return old.actor===actor&&old.source==='ybt-session-result'&&old.fingerprint===fingerprint?
        response(200,{summary:old.summary,count:old.count,next:old.next,pageFingerprint:old.pageFingerprint}):response(409,{error:'request_id_used'});
      const slotKey='ybt:'+b.handle.toLowerCase(),slot=s.state.sync[slotKey],now=clock(),day=Math.floor(now/86400000);
      if(q.cursor!==0&&(slot?.next!==q.cursor||slot.binding!==b.id))return response(409,{error:'cursor_changed'});
      const used=slot?.day===day?slot.used:0;
      if(Number.isFinite(Date.parse(slot?.at))&&now-Date.parse(slot.at)<5000||used>=100)
        return response(429,{error:'rate_limited'},{'Retry-After':'6'});
      const pageFingerprint=await hash(JSON.stringify(rows.map(r=>r.rid).sort()));
      const core=request('sync',{oj:'ybt',cursor:q.cursor},q.id);
      const updated=await applyRequest({scope:'Submissions',roster:s.roster,state:s.state,actor,req:core,now:new Date(now).toISOString(),
        allowYbtSync:'session',fetchRows:async(oj,h,c)=>{if(oj!=='ybt'||h!==b.handle||c!==q.cursor)throw Error('Binding changed');return {rows,next:q.next};}});
      const nextState=JSON.parse(updated.files['data/state.json']),audit='audit/'+q.id+'.json';
      Object.assign(nextState.sync[slotKey],{binding:b.id,day,used:used+1});
      const note={source:'ybt-session-result',fingerprint,count:rows.length,next:q.next,pageFingerprint,summary:updated.summary};
      Object.assign(nextState.done[q.id],note);
      updated.files['data/state.json']=JSON.stringify(nextState);
      updated.files[audit]=JSON.stringify({...JSON.parse(updated.files[audit]),...note});
      if(await storage.compareAndWrite('Submissions',s.head,updated.files))return response(200,{summary:note.summary,count:note.count,next:note.next,pageFingerprint});
    }
    return response(409,{error:'state_changed'});
  }catch{return response(503,{error:'unavailable'});}
}
