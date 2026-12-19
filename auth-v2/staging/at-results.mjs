import {applyRequest,hash,isId,member,request} from '../../lib/core.mjs';
import {reserveCfImport} from './cf-practice.mjs';

export const AT_RESULTS_ROUTE='/api/oj/atcoder-results';
export const atResultsEnabled=env=>env.ORBIT_PREVIEW_STORAGE==='d1-durable'&&env.ORBIT_AT_RESULT_SYNC!=='disabled';
const name=x=>typeof x==='string'&&/^[a-zA-Z0-9_][a-zA-Z0-9_-]{0,69}$/.test(x);
export const approvedOwnAt=(state,id)=>{
  const b=state?.bindings?.[id+':at'];
  return b?.by===id&&b.oj==='at'&&b.status==='approved'&&isId(b.id)&&/^[A-Za-z0-9_]{1,32}$/.test(b.handle??'')?b:null;
};
const resultSet=new Set(['AC','WA','TLE','MLE','RE','CE','OLE','IE','QLE','PE','WAIT','WJ','WR','JUDGING']);
const response=(n,body,headers={})=>Response.json(body,{status:n,headers:{'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',...headers}});
async function readSmallJson(stream,max){
  if(!stream)throw Error('Missing stream');
  const bytes=new Uint8Array(max),reader=stream.getReader();let size=0;
  try{
    for(;;){
      const {done,value}=await reader.read();if(done)break;
      if(size+value.length>max){await reader.cancel();throw Error('Response too large');}
      bytes.set(value,size);size+=value.length;
    }
  }finally{reader.releaseLock();}
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(0,size)));
}
export async function fetchAtResults(handle,q,fetcher,now){
  if(!/^[A-Za-z0-9_]{1,32}$/.test(handle)||!name(q?.task)||!name(q?.contest))throw Error('Bad target');
  const url=new URL('https://kenkoooo.com/atcoder/atcoder-api/v3/user/submissions');
  url.search=new URLSearchParams({user:handle,from_second:String(q.since)});
  const res=await fetcher(url,{method:'GET',redirect:'manual',signal:AbortSignal.timeout(10000),headers:{Accept:'application/json'}});
  if(res.status===429)throw Object.assign(Error('Provider limited'),{tooSoon:true});
  if(!res.ok||Number(res.headers.get('Content-Length'))>768*1024)throw Error('Provider unavailable');
  const raw=await readSmallJson(res.body,768*1024);
  if(!Array.isArray(raw)||raw.length>500)throw Error('Invalid AtCoder response');
  const entries=new Map();
  for(const a of raw){
    if(typeof a?.user_id!=='string'||a.user_id.toLowerCase()!==handle.toLowerCase()||a.contest_id!==q.contest||a.problem_id!==q.task||
      !Number.isSafeInteger(a.id)||a.id<1||!Number.isSafeInteger(a.epoch_second)||a.epoch_second<q.since||a.epoch_second>now+90||
      typeof a.language!=='string'||!a.language.trim()||a.language.length>100||/[\x00-\x1f\x7f]/.test(a.language))continue;
    const r=resultSet.has(a.result)?a.result:'UNKNOWN', result=['WJ','WR','JUDGING'].includes(r)?'WAIT':r;
    entries.set(a.id,{rid:a.id,task:q.task,contest:q.contest,result,language:a.language,
      time:new Date(a.epoch_second*1000).toISOString(),score:Number.isFinite(a.point)&&a.point>=0?a.point:null,visibility:'origin'});
  }
  return {rows:[...entries.values()].sort((a,b)=>b.rid-a.rid).slice(0,20),next:null};
}
export async function serveAtResults(req,env,session,storage,fetcher=fetch){
  const u=new URL(req.url);
  if(!atResultsEnabled(env)||u.pathname!==AT_RESULTS_ROUTE||u.search)return response(404,{error:'not_found'});
  if(req.method!=='POST')return response(405,{error:'method'},{Allow:'POST'});
  if(req.headers.get('Origin')!==env.APP_ORIGIN||!['same-origin',null].includes(req.headers.get('Sec-Fetch-Site')))return response(403,{error:'origin'});
  if(!/^application\/json(?:\s*;\s*charset\s*=\s*utf-8)?$/i.test(req.headers.get('Content-Type')??''))return response(415,{error:'content_type'});
  const actor=String(session?.github_id??'');
  if(!/^[1-9]\d{0,15}$/.test(actor))return response(401,{error:'signed_out'});
  let q;try{q=await readSmallJson(req.body,1024);}catch{return response(400,{error:'bad_request'});}
  const now=Math.floor(Date.now()/1000);
  if(!q||Object.getPrototypeOf(q)!==Object.prototype||Object.keys(q).length!==4||!isId(q.id)||!name(q.task)||!name(q.contest)||
    !Number.isSafeInteger(q.since)||q.since<now-86400||q.since>now+30)return response(400,{error:'bad_request'});
  try{
    const fingerprint=await hash(JSON.stringify([q.task,q.contest,q.since]));
    let found=null,selected=null;
    for(let i=0;i<3;i++){
      const s=await storage.snapshot('Submissions',{atResult:q.id,atIds:found?.rows.map(r=>r.rid)??[]});
      member(s.roster,actor);
      const b=approvedOwnAt(s.state,actor);
      if(!b)return response(403,{error:'bind_first'});
      if(selected&&(b.id!==selected.id||b.handle!==selected.handle))return response(409,{error:'binding_changed'});
      const old=s.state.done[q.id];
      if(old)return old.actor===actor&&old.source==='atcoder-public-result'&&old.fingerprint===fingerprint?
        response(200,{summary:old.summary,count:old.count,pending:old.pending}):response(409,{error:'request_id_used'});
      if(!found){
        selected={id:b.id,handle:b.handle};
        // Conservatively share one provider budget with other public imports.
        const budget=await reserveCfImport(env.DB,actor);
        if(!budget.allowed)return response(429,{error:'rate_limited'},{'Retry-After':String(budget.retryAfter)});
        try{found=await fetchAtResults(selected.handle,q,fetcher,now);}
        catch(e){return e.tooSoon?response(429,{error:'rate_limited'},{'Retry-After':'30'}):response(502,{error:'provider_unavailable'});}
        if(!found.rows.length)return response(200,{count:0,pending:true,summary:'暂未查到本题的公开记录，稍后可再同步。'});
        // The next loop pins the current binding, replay receipt and just the trusted result IDs.
        i--;continue;
      }
      const core=request('sync',{oj:'at',cursor:q.since},q.id);
      const updated=await applyRequest({scope:'Submissions',roster:s.roster,state:s.state,actor,req:core,now:new Date().toISOString(),
        fetchRows:async(oj,handle,cursor)=>{if(oj!=='at'||handle!==selected.handle||cursor!==q.since)throw Error('Binding changed');return found;}});
      const next=JSON.parse(updated.files['data/state.json']), oldAudit='audit/'+q.id+'.json';
      const count=found.rows.length,pending=found.rows.some(r=>r.result==='WAIT'||r.result==='UNKNOWN');
      const summary=updated.summary+(pending?'；有结果尚未出齐，可稍后重试。':'');
      const note={source:'atcoder-public-result',fingerprint,count,pending,summary};
      Object.assign(next.done[q.id],note);
      updated.files['data/state.json']=JSON.stringify(next);
      updated.files[oldAudit]=JSON.stringify({...JSON.parse(updated.files[oldAudit]),...note});
      if(await storage.compareAndWrite('Submissions',s.head,updated.files))return response(200,{summary,count,pending});
    }
    return response(409,{error:'state_changed'});
  }catch{return response(503,{error:'unavailable'});}
}
