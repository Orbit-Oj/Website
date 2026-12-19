import {applyRequest,isId,member,request} from '../../lib/core.mjs';

export const LUOGU_PRACTICE_ROUTE='/api/oj/luogu-practice';
export const luoguPracticeEnabled=env=>env.ORBIT_PREVIEW_STORAGE==='d1-durable'&&env.ORBIT_LUOGU_PRACTICE_IMPORT==='enabled';
const uidPattern=/^[1-9]\d{0,14}$/;
const problemPattern=/^[PB][1-9]\d{0,7}$/;
const noStore={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'};
const out=(s,body,h={})=>Response.json(body,{status:s,headers:{...noStore,...h}});

export function parseLuoguPractice(html,uid){
  if(typeof html!=='string'||html.length>2e6||!uidPattern.test(uid))throw Error('Unsupported practice page');
  // Read only the page's already-published aggregate, not individual records.
  const chunks=[...html.matchAll(/<script\b(?=[^>]*\sid=["']lentille-context["'])(?=[^>]*\stype=["']application\/json["'])[^>]*>([\s\S]*?)<\/script\s*>/gi)];
  if(chunks.length!==1)throw Error('Practice page not available');
  const snapshot=JSON.parse(chunks[0][1]), d=snapshot?.data;
  if(snapshot.status!==200||String(d?.user?.uid)!==uid)throw Error('Practice identity mismatch');
  function ids(list){
    if(!Array.isArray(list)||list.length>16000||!list.every(row=>typeof row?.pid==='string'))throw Error('Unexpected practice list');
    return [...new Set(list.map(x=>x.pid).filter(x=>problemPattern.test(x)))].sort();
  }
  const passed=ids(d.passed), passedSet=new Set(passed);
  return {passed,attempted:ids(d.submitted).filter(x=>!passedSet.has(x))};
}
async function loadLuoguPractice(uid,fetchImpl){
  const res=await fetchImpl('https://www.luogu.com.cn/user/'+uid+'/practice',{
    method:'GET',redirect:'manual',signal:AbortSignal.timeout(12000),
    headers:{Accept:'text/html','User-Agent':'Orbit-OJ-Practice-Import'},
  });
  const max=2*1024*1024;
  if(!res.ok||!res.body||!/text\/html/i.test(res.headers.get('Content-Type')??'')||Number(res.headers.get('Content-Length'))>max)
    throw Error('Public practice page not available');
  const reader=res.body.getReader(), dec=new TextDecoder('utf-8',{fatal:true});
  let text='',size=0;
  try {
    for(;;){
      const {done,value}=await reader.read();if(done)break;
      size+=value.length;if(size>max){await reader.cancel();throw Error('Practice page too large');}
      text+=dec.decode(value,{stream:true});
    }
    text+=dec.decode();
  } finally {reader.releaseLock();}
  return parseLuoguPractice(text,uid);
}
async function rate(db,id){
  return db.prepare(`INSERT INTO orbit_v2_lg_import_limits(actor,at)
    SELECT ?,unixepoch() WHERE NOT EXISTS(SELECT 1 FROM orbit_v2_lg_import_limits WHERE at>unixepoch()-3)
    ON CONFLICT(actor) DO UPDATE SET at=excluded.at WHERE at<=excluded.at-600
    RETURNING actor`).bind(Number(id)).first();
}
export async function serveLuoguPractice(req,env,session,storage,fetchImpl=fetch){
  const u=new URL(req.url);
  if(!luoguPracticeEnabled(env)||u.pathname!==LUOGU_PRACTICE_ROUTE||u.search)return out(404,{error:'not_found'});
  if(req.method!=='POST')return out(405,{error:'method'},{Allow:'POST'});
  if(req.headers.get('Origin')!==env.APP_ORIGIN||!['same-origin',null].includes(req.headers.get('Sec-Fetch-Site')))return out(403,{error:'origin'});
  if(!/^application\/json(?:\s*;\s*charset\s*=\s*utf-8)?$/i.test(req.headers.get('Content-Type')??''))return out(415,{error:'content_type'});
  const actor=String(session?.github_id??'');
  if(!/^\d{1,16}$/.test(actor))return out(401,{error:'signed_out'});
  const reader=req.body?.getReader();
  if(!reader)return out(400,{error:'bad_request'});
  let raw='',size=0;
  try{
    const dec=new TextDecoder('utf-8',{fatal:true});
    for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>256){await reader.cancel();return out(413,{error:'too_large'});}raw+=dec.decode(value,{stream:true});}
    raw+=dec.decode();
  }catch{return out(400,{error:'bad_request'});}
  finally{reader.releaseLock();}
  let id;
  try{
    const p=JSON.parse(raw);
    if(!p||Object.keys(p).length!==1||!Object.hasOwn(p,'id')||!isId(p.id))return out(400,{error:'bad_request'});
    id=p.id;
  }catch{return out(400,{error:'bad_request'});}
  try{
    let imported=null, originalUid=null;
    for(let i=0;i<3;i++){
      const s=await storage.snapshot('Submissions',{luoguPractice:id});
      const who=member(s.roster,actor), b=s.state.bindings?.[actor+':lg'];
      if(b?.by!==actor||b.oj!=='lg'||b.status!=='approved'||!uidPattern.test(b.handle??''))return out(403,{error:'bind_first'});
      if(originalUid!==null&&originalUid!==b.handle)return out(409,{error:'binding_changed'});
      const old=s.state.done?.[id];
      if(old)return old.actor===actor&&old.op==='practiceList'&&old.source==='luogu-public-practice'?
        out(200,{summary:old.summary}):out(409,{error:'request_id_used'});
      if(imported===null){
        originalUid=b.handle;
        if(!await rate(env.DB,actor))return out(429,{error:'rate_limited'},{'Retry-After':'600'});
        try{imported=await loadLuoguPractice(b.handle,fetchImpl);}catch{return out(502,{error:'practice_unavailable'});}
      }
      const payload=request('practiceList',{oj:'lg',...imported},id);
      const result=await applyRequest({scope:'Submissions',roster:s.roster,state:s.state,actor:who.id,req:payload,now:new Date().toISOString()});
      const state=JSON.parse(result.files['data/state.json']);
      const summary='已导入洛谷练习：通过 '+imported.passed.length+' 题，尝试 '+imported.attempted.length+' 题';
      state.practice[actor+':lg'].origin='luogu-public-practice';
      Object.assign(state.done[id],{source:'luogu-public-practice',summary});
      result.files['data/state.json']=JSON.stringify(state);
      const ap='audit/'+id+'.json', audit=JSON.parse(result.files[ap]);
      result.files[ap]=JSON.stringify({...audit,source:'luogu-public-practice',summary});
      if(await storage.compareAndWrite('Submissions',s.head,result.files))return out(200,{summary});
    }
    return out(409,{error:'state_changed'});
  }catch{return out(503,{error:'unavailable'});}
}
