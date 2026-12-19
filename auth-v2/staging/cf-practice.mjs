// Anonymous public Codeforces metadata via the documented user.status API.
// This module cannot select an upstream host, authentication method, or endpoint from caller input.
const batch=20, maxFrom=181, responseBytes=256*1024;
const own=(x,k)=>x&&typeof x==='object'&&Object.hasOwn(x,k)?x[k]:undefined;
const known=Object.freeze({OK:'AC',WRONG_ANSWER:'WA',TIME_LIMIT_EXCEEDED:'TLE',MEMORY_LIMIT_EXCEEDED:'MLE',
  IDLENESS_LIMIT_EXCEEDED:'ILE',COMPILATION_ERROR:'CE',RUNTIME_ERROR:'RE',PRESENTATION_ERROR:'PE',
  CHALLENGED:'CHALLENGED',SKIPPED:'SKIPPED',PARTIAL:'PARTIAL',FAILED:'FAILED',SECURITY_VIOLATED:'SECURITY_VIOLATED',
  TESTING:'WAIT',REJECTED:'REJECTED',INPUT_PREPARATION_CRASHED:'INPUT_PREPARATION_CRASHED',CRASHED:'CRASHED'});
export const cfImportEnabled=env=>env.ORBIT_PREVIEW_STORAGE==='d1-durable'&&env.ORBIT_CF_PRACTICE_IMPORT==='enabled';
export const validCfCursor=c=>Number.isSafeInteger(c)&&(c===0||c>=21&&c<=maxFrom&&(c-1)%batch===0);
const goodHandle=h=>typeof h==='string'&&/^[A-Za-z0-9_.-]{1,32}$/.test(h)&&!/^\.+$/.test(h);
export function approvedOwnCf(state,actor) {
  const b=own(state?.bindings,actor+':cf');
  return b?.by===actor&&b.oj==='cf'&&b.status==='approved'&&goodHandle(b.handle)&&typeof b.id==='string' ? b : null;
}
function limitError(state){return Object.assign(Error('Codeforces metadata unavailable'),{code:state});}
async function boundedJSON(r) {
  if(!r.body||Number(r.headers.get('Content-Length'))>responseBytes)throw limitError('source_unavailable');
  const reader=r.body.getReader(), out=new Uint8Array(responseBytes);let n=0;
  try {while(true){const x=await reader.read();if(x.done)break;if(n+x.value.length>out.length){await reader.cancel();throw limitError('source_unavailable');}out.set(x.value,n);n+=x.value.length;}}
  finally {reader.releaseLock();}
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(out.subarray(0,n)));
}
export async function fetchCfPractice(handle,cursor,fetcher=fetch) {
  if(!goodHandle(handle)||!validCfCursor(cursor))throw limitError('bad_request');
  const from=cursor||1, url=new URL('https://codeforces.com/api/user.status');
  url.search=new URLSearchParams({handle,from:String(from),count:String(batch)});
  try {
    const r=await fetcher(url,{method:'GET',headers:{Accept:'application/json'},redirect:'manual',credentials:'omit',signal:AbortSignal.timeout(10000)});
    if(r.status===429)throw limitError('rate_limited');
    if(!r.ok)throw limitError('source_unavailable');
    const data=await boundedJSON(r);
    if(data?.status==='FAILED'&&/^Call limit exceeded\b/i.test(data.comment??''))throw limitError('rate_limited');
    if(data?.status!=='OK'||!Array.isArray(data.result)||data.result.length>batch)throw limitError('source_unavailable');
    const ids=new Set(), rows=[], eq=h=>typeof h==='string'&&h.toLowerCase()===handle.toLowerCase();
    for(const x of data.result){
      const members=x?.author?.members, cid=x?.contestId, index=x?.problem?.index, lang=x?.programmingLanguage, ts=x?.creationTimeSeconds;
      if(!Array.isArray(members)||members.length!==1||!eq(members[0]?.handle)||!Number.isSafeInteger(x?.id)||x.id<1||ids.has(x.id)||
         !Number.isSafeInteger(cid)||cid<1||cid>=100000||(x.problem?.contestId!==undefined&&x.problem.contestId!==cid)||
         typeof index!=='string'||!/^[A-Z][A-Z0-9]{0,5}$/.test(index)||typeof lang!=='string'||!lang.trim()||lang.length>100||/[\x00-\x1f\x7f]/.test(lang)||
         !Number.isSafeInteger(ts)||ts<946684800||ts>Math.floor(Date.now()/1000)+300)continue;
      ids.add(x.id);
      // Only a genuine Codeforces OK result counts as accepted. Unknown/future/provisional values never become AC.
      const result=typeof x.verdict==='string'&&Object.hasOwn(known,x.verdict)?known[x.verdict]:'UNKNOWN';
      rows.push({rid:x.id,task:'CF'+cid+index,contest:cid,result,language:lang,time:new Date(ts*1000).toISOString()});
    }
    return {rows,next:data.result.length===batch&&from+batch<=maxFrom?from+batch:null};
  }catch(e){if(e?.code==='rate_limited')throw e;throw limitError('source_unavailable');}
}
export async function reserveCfImport(db,actor,now=Date.now()) {
  const day=Math.floor(now/86400000), claim=crypto.randomUUID();
  const statements=[db.prepare(`UPDATE orbit_v2_cf_provider_budget SET available_at=?,claim=?
    WHERE singleton=1 AND available_at<=? AND NOT EXISTS(
      SELECT 1 FROM orbit_v2_cf_actor_budget WHERE github_id=? AND (available_at>? OR (day=? AND used>=30)))`)
    .bind(now+2500,claim,now,Number(actor),now,day),db.prepare(`INSERT INTO orbit_v2_cf_actor_budget(github_id,available_at,day,used)
      SELECT ?,?,?,1 WHERE EXISTS(SELECT 1 FROM orbit_v2_cf_provider_budget WHERE singleton=1 AND claim=?)
      ON CONFLICT(github_id) DO UPDATE SET available_at=excluded.available_at,used=CASE WHEN day=excluded.day THEN used+1 ELSE 1 END,day=excluded.day`)
    .bind(Number(actor),now+20000,day,claim)];
  const result=await db.batch(statements);
  if(result[0].meta.changes===1)return {allowed:true};
  const [g,a]=await db.batch([db.prepare('SELECT available_at FROM orbit_v2_cf_provider_budget WHERE singleton=1'),
    db.prepare('SELECT available_at,day,used FROM orbit_v2_cf_actor_budget WHERE github_id=?').bind(Number(actor))]);
  const u=a.results[0], window=u?.day===day&&u.used>=30?(day+1)*86400000:0;
  return {allowed:false,retryAfter:Math.max(1,Math.ceil((Math.max(g.results[0]?.available_at??0,u?.available_at??0,window)-now)/1000))};
}
