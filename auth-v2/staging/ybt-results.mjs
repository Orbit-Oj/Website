import {applyRequest,hash,isId,member,normalize,request} from '../../lib/core.mjs';

export const YBT_RESULTS_ROUTE='/api/oj/ybt-results';
export const ybtResultsEnabled=env=>env.ORBIT_PREVIEW_STORAGE==='d1-durable'&&env.ORBIT_YBT_RESULT_SYNC==='enabled';
const uid=h=>typeof h==='string'&&/^Uid[1-9]\d{0,14}$/.test(h);
export const validYbtCursor=c=>Number.isSafeInteger(c)&&c>=0&&c<=19980&&c%20===0;
export function approvedOwnYbt(state,actor){
  const b=state?.bindings?.[actor+':ybt'];
  return b?.by===actor&&b.oj==='ybt'&&b.status==='approved'&&b.ownershipVerified===true&&isId(b.id)&&uid(b.handle)?b:null;
}
const base='https://ybt.ssoier.cn/status.php';
const fail=code=>Object.assign(Error('YBT public records unavailable'),{code});
const decode=s=>s.replace(/&(?:nbsp|amp|lt|gt|quot|#39|#\d{1,7}|#x[0-9a-f]{1,6});/gi,m=>{
  const v=m.slice(1,-1).toLowerCase(), n=v.startsWith('#x')?parseInt(v.slice(2),16):v.startsWith('#')?Number(v.slice(1)):NaN;
  return Number.isInteger(n)&&n>0&&n<=0x10ffff?String.fromCodePoint(n):({nbsp:' ',amp:'&',lt:'<',gt:'>',quot:'"'})[v]??m;
});
const txt=s=>decode(s.replace(/<[^>]*>/g,'')).replace(/\s+/g,' ').trim();
const attrs=s=>{
  const out=Object.create(null);
  for(const a of s.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)){
    const k=a[1].toLowerCase();if(Object.hasOwn(out,k))throw fail('provider_unavailable');
    out[k]=decode(a[2]??a[3]??a[4]);
  }
  return out;
};
const anchors=s=>[...s.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi)].map(a=>({href:attrs(a[1]).href,label:txt(a[2])}));
const exactUrl=(href,path)=>{
  try{const u=new URL(href,base);return u.origin==='https://ybt.ssoier.cn'&&u.pathname===path&&!u.username&&!u.password&&!u.hash?u:null;}catch{return null;}
};
const pointResults=new Set(['答案正确','答案错误','时间超限','运行错误','内存超限','输出超限','格式错误','系统错误','编译错误','未通过','通过','时间限制超出','内存限制超出','等待评测','评测中','部分正确']);
function points(body){
  const lines=body.split(/<br\s*\/?\s*>/gi).map(txt).filter(Boolean);
  if(!lines.length||lines.length>100)return undefined;
  const list=[],seen=new Set();
  for(const line of lines){
    const p=/^测试点\s*([1-9]\d{0,2})\s*[:：]\s*(.+?)(?:\s+(\d{1,9})\s*KB\s+(\d{1,9})\s*MS)?$/i.exec(line);
    if(!p||!pointResults.has(p[2])||seen.has(+p[1]))return undefined;
    seen.add(+p[1]);list.push({index:+p[1],result:p[2],memoryKb:p[3]===undefined?null:+p[3],timeMs:p[4]===undefined?null:+p[4]});
  }
  return list;
}
// Only the known public status table is accepted. A lost filter, mixed accounts,
// unexpected pagination, or unknown table layout must never become cloud records.
export function parseYbtPage(raw,handle,cursor){
  if(typeof raw!=='string'||raw.length>1024*1024||!uid(handle)||!validYbtCursor(cursor))throw fail('bad_request');
  const html=raw.replace(/<!--[\s\S]*?-->|<script\b[^>]*>[\s\S]*?<\/script\s*>|<style\b[^>]*>[\s\S]*?<\/style\s*>/gi,'');
  const filters=[...html.matchAll(/<input\b([^>]*)>/gi)].map(m=>attrs(m[1])).filter(a=>a.name==='showname');
  if(filters.length!==1||filters[0].value!==handle)throw fail('filter_mismatch');
  // Traverse table tags rather than using a greedy table regex: the old site
  // can nest the status table inside a layout table and omit closing TD/TR tags.
  const tableStack=[], tables=[];
  const closeCell=(t,end)=>{if(t?.cell!==null&&t?.cell!==undefined){t.row.push(html.slice(t.cell,end));t.cell=null;}};
  const closeRow=(t,end)=>{if(t?.row){closeCell(t,end);t.rows.push(t.row);t.row=null;}};
  for(const tag of html.matchAll(/<\/?(?:table|tr|td|th)\b[^>]*>/gi)){
    const name=/^<(\/?)([a-z]+)/i.exec(tag[0]),end=tag.index,closing=!!name[1],kind=name[2].toLowerCase();
    let t=tableStack.at(-1);
    if(kind==='table'){
      if(!closing){tableStack.push({rows:[],row:null,cell:null});continue;}
      if(t){closeRow(t,end);tables.push(tableStack.pop().rows);}continue;
    }
    if(!t)continue;
    if(kind==='tr'){closeRow(t,end);if(!closing)t.row=[];continue;}
    if(t.row){closeCell(t,end);if(!closing)t.cell=end+tag[0].length;}
  }
  let table;
  for(const rs of tables){
    const i=rs.findIndex(row=>{
      const h=row.map(txt);return h.length===7&&h[0]==='用户名'&&h[1]==='运行编号'&&h[2]==='题目号'&&h[3].startsWith('评测结果')&&h[4]==='语言'&&h[6]==='提交时间';
    });
    if(i>=0){if(table)throw fail('provider_unavailable');table=rs.slice(i+1);}
  }
  if(!table||table.length>20)throw fail('provider_unavailable');
  const rows=[],ids=new Set();
  for(const cells of table){
    if(cells.length!==7)throw fail('provider_unavailable');
    const users=anchors(cells[0]), user=users.length===1&&exactUrl(users[0].href,'/userinfo.php');
    if(!user||user.searchParams.get('name')!==handle||txt(cells[0])!==handle)throw fail('filter_mismatch');
    const rid=txt(cells[1]),task=txt(cells[2]),language=txt(cells[4]),stamp=txt(cells[6]);
    if(!/^[1-9]\d{0,17}$/.test(rid)||ids.has(rid)||!/^[1-9]\d{0,9}$/.test(task)||!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(stamp))throw fail('provider_unavailable');
    ids.add(rid);
    const divs=[...cells[3].matchAll(/<div\b([^>]*)>([\s\S]*?)<\/div\s*>/gi)];
    if(divs.length>1||divs.length===1&&attrs(divs[0][1]).id!==rid)throw fail('provider_unavailable');
    const summary=txt(cells[3].replace(/<div\b[^>]*>[\s\S]*?<\/div\s*>/gi,''));
    const m=/^(.+?)(?:\s*(\d{1,3})\s*分)?$/.exec(summary);
    if(!m||m[1].length>64)throw fail('provider_unavailable');
    const result=m[1].trim(), score=m[2]===undefined?null:+m[2];
    if(!['通过','未通过','编译错误','运行错误','时间超限','内存超限','输出超限','格式错误','系统错误','答案错误','等待评测','评测中','正在评测','排队中','部分正确'].includes(result)||!/^[a-z0-9+.#() /_-]{1,32}$/i.test(language))throw fail('provider_unavailable');
    const detail=divs.length?points(divs[0][2]):undefined;
    const row={rid,task,result,language,time:stamp.replace(' ','T')+'+08:00',score,...(detail?{points:detail}:{})};
    // Normalize here too, before any D1 state can be mutated.
    normalize('ybt',handle,row);rows.push(row);
  }
  const nextLinks=anchors(html).filter(a=>/^下一页(?:\s*>>?|\s*»)?$/.test(a.label));
  let next=null;
  if(nextLinks.length){
    const u=nextLinks.length===1&&exactUrl(nextLinks[0].href,'/status.php');
    const expected=cursor+20;
    if(!u||!table.length||!validYbtCursor(expected)||u.searchParams.get('start')!==String(expected)||
      u.searchParams.get('showname')!==handle||['showpid','showres','showlang'].some(k=>u.searchParams.get(k)!=='')||
      [...u.searchParams].length!==5)throw fail('filter_mismatch');
    next=expected;
  }
  return {rows,next};
}
async function smallText(stream,max,encoding='utf-8'){
  if(!stream)throw fail('provider_unavailable');
  const data=new Uint8Array(max),reader=stream.getReader();let n=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;if(n+value.length>max){await reader.cancel();throw fail('provider_unavailable');}data.set(value,n);n+=value.length;}}
  finally{reader.releaseLock();}
  return new TextDecoder(encoding,{fatal:true}).decode(data.subarray(0,n));
}
export async function fetchYbtPage(handle,cursor,fetcher=fetch){
  if(!uid(handle)||!validYbtCursor(cursor))throw fail('bad_request');
  const url=new URL(base);url.search=new URLSearchParams({start:String(cursor),showname:handle,showpid:'',showres:'',showlang:''});
  const r=await fetcher(url,{method:'GET',redirect:'manual',credentials:'omit',signal:AbortSignal.timeout(12000),headers:{Accept:'text/html'}});
  if(r.status===429)throw fail('rate_limited');
  const type=r.headers.get('Content-Type')??'';
  if(!r.ok||!/^text\/html\b/i.test(type)||Number(r.headers.get('Content-Length'))>1024*1024)throw fail('provider_unavailable');
  const encoding=/charset\s*=\s*["']?(gbk|gb2312|gb18030)/i.test(type)?'gb18030':'utf-8';
  return parseYbtPage(await smallText(r.body,1024*1024,encoding),handle,cursor);
}
export async function reserveYbtImport(db,actor,now=Date.now()){
  const day=Math.floor(now/86400000),claim=crypto.randomUUID();
  const r=await db.batch([
    db.prepare(`UPDATE orbit_v2_ybt_provider_budget SET available_at=?,claim=? WHERE singleton=1 AND available_at<=? AND NOT EXISTS(
      SELECT 1 FROM orbit_v2_ybt_actor_budget WHERE github_id=? AND (available_at>? OR (day=? AND used>=100)))`).bind(now+6000,claim,now,Number(actor),now,day),
    db.prepare(`INSERT INTO orbit_v2_ybt_actor_budget(github_id,available_at,day,used)
      SELECT ?,?,?,1 WHERE EXISTS(SELECT 1 FROM orbit_v2_ybt_provider_budget WHERE singleton=1 AND claim=?)
      ON CONFLICT(github_id) DO UPDATE SET available_at=excluded.available_at,used=CASE WHEN day=excluded.day THEN used+1 ELSE 1 END,day=excluded.day`).bind(Number(actor),now+6000,day,claim)
  ]);
  return r[0].meta.changes===1;
}
const response=(n,body,headers={})=>Response.json(body,{status:n,headers:{'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',...headers}});
export async function serveYbtResults(req,env,session,storage,fetcher=fetch,reserve=reserveYbtImport){
  const u=new URL(req.url);
  if(!ybtResultsEnabled(env)||u.pathname!==YBT_RESULTS_ROUTE||u.search)return response(404,{error:'not_found'});
  if(req.method!=='POST')return response(405,{error:'method'},{Allow:'POST'});
  if(req.headers.get('Origin')!==env.APP_ORIGIN||!['same-origin',null].includes(req.headers.get('Sec-Fetch-Site')))return response(403,{error:'origin'});
  if(!/^application\/json(?:\s*;\s*charset\s*=\s*utf-8)?$/i.test(req.headers.get('Content-Type')??''))return response(415,{error:'content_type'});
  const actor=String(session?.github_id??'');
  if(!/^[1-9]\d{0,15}$/.test(actor))return response(401,{error:'signed_out'});
  let q;try{q=JSON.parse(await smallText(req.body,1024));}catch{return response(400,{error:'bad_request'});}
  if(!q||Object.getPrototypeOf(q)!==Object.prototype||Object.keys(q).length!==2||!isId(q.id)||!validYbtCursor(q.cursor))return response(400,{error:'bad_request'});
  try{
    let found=null,selected=null;
    for(let i=0;i<3;i++){
      const s=await storage.snapshot('Submissions',{ybtResult:q.id,ybtIds:found?.rows.map(r=>r.rid)??[]});
      member(s.roster,actor);
      const b=approvedOwnYbt(s.state,actor);
      if(!b)return response(403,{error:'bind_first'});
      if(selected&&(selected.id!==b.id||selected.handle!==b.handle))return response(409,{error:'binding_changed'});
      const fingerprint=await hash(JSON.stringify([b.id,b.handle,q.cursor]));
      const old=s.state.done[q.id];
      if(old)return old.actor===actor&&old.source==='ybt-public-result'&&old.fingerprint===fingerprint?
        response(200,{summary:old.summary,count:old.count,next:old.next,pageFingerprint:old.pageFingerprint}):response(409,{error:'request_id_used'});
      const slot=s.state.sync['ybt:'+b.handle.toLowerCase()];
      if(q.cursor!==0&&slot?.next!==q.cursor)return response(409,{error:'cursor_changed'});
      if(!found){
        selected={id:b.id,handle:b.handle};
        if(!await reserve(env.DB,actor))return response(429,{error:'rate_limited'},{'Retry-After':'6'});
        try{found=await fetchYbtPage(b.handle,q.cursor,fetcher);}catch(e){
          return e.code==='rate_limited'?response(429,{error:'rate_limited'},{'Retry-After':'30'}):response(502,{error:e.code==='filter_mismatch'?'filter_mismatch':'provider_unavailable'});
        }
        i--;continue;
      }
      const pageFingerprint=await hash(JSON.stringify(found.rows.map(r=>r.rid).sort()));
      const core=request('sync',{oj:'ybt',cursor:q.cursor},q.id);
      const updated=await applyRequest({scope:'Submissions',roster:s.roster,state:s.state,actor,req:core,now:new Date().toISOString(),allowYbtSync:true,
        fetchRows:async(oj,h,c)=>{if(oj!=='ybt'||h!==b.handle||c!==q.cursor)throw fail('binding_changed');return found;}});
      const nextState=JSON.parse(updated.files['data/state.json']),audit='audit/'+q.id+'.json';
      const note={source:'ybt-public-result',fingerprint,count:found.rows.length,next:found.next,pageFingerprint,summary:updated.summary};
      Object.assign(nextState.done[q.id],note);
      updated.files['data/state.json']=JSON.stringify(nextState);
      updated.files[audit]=JSON.stringify({...JSON.parse(updated.files[audit]),...note});
      if(await storage.compareAndWrite('Submissions',s.head,updated.files))return response(200,{summary:note.summary,count:note.count,next:note.next,pageFingerprint});
    }
    return response(409,{error:'state_changed'});
  }catch{return response(503,{error:'unavailable'});}
}
