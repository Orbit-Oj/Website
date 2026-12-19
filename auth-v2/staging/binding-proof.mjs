import {isId,member,validHandle} from '../../lib/core.mjs';
import {reserveCfImport} from './cf-practice.mjs';

export const BINDING_PROOF_ROUTE='/api/oj/binding-proof';
export const bindingProofEnabled=env=>env.ORBIT_PREVIEW_STORAGE==='d1-durable'&&env.ORBIT_BINDING_PROOF!=='disabled';
const reply=(status,body,more={})=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store',...more}});
async function readText(body,limit){
  if(!body)throw Error('Missing body');
  const r=body.getReader(), out=new Uint8Array(limit);
  let length=0;
  try{
    for(;;){
      const {done,value}=await r.read();
      if(done)break;
      if(length+value.length>limit){void r.cancel().catch(()=>{});throw Error('Body exceeded limit');}
      out.set(value,length);length+=value.length;
    }
  }finally{r.releaseLock();}
  return new TextDecoder('utf-8',{fatal:true}).decode(out.subarray(0,length));
}

export async function checkBindingField(binding, fetcher=fetch){
  const {oj,id}=binding;
  if(!isId(id)||!['cf','at'].includes(oj))throw Error('Invalid binding');
  const handle=validHandle(oj,binding.handle);
  if(/^\.+$/.test(handle))throw Error('Invalid handle');
  const token='ORBIT-'+id;
  const url=oj==='cf'?new URL('https://codeforces.com/api/user.info'):new URL('https://atcoder.jp/users/'+encodeURIComponent(handle));
  url.search=new URLSearchParams(oj==='cf'?{handles:handle,checkHistoricHandles:'false'}:{lang:'en'});
  const r=await fetcher(url,{method:'GET',redirect:'error',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(8000),headers:{Accept:oj==='cf'?'application/json':'text/html'}});
  if(r.status===429)throw Object.assign(Error('Provider limited'),{limited:true});
  if(!r.ok||!r.headers.get('Content-Type')?.toLowerCase().startsWith(oj==='cf'?'application/json':'text/html'))throw Error('Provider unavailable');
  const content=await readText(r.body,oj==='cf'?16*1024:256*1024);
  if(oj==='cf'){
    const data=JSON.parse(content), u=data?.result?.[0];
    if(data?.status==='FAILED'&&/^Call limit exceeded\b/i.test(data.comment??''))throw Object.assign(Error('Provider limited'),{limited:true});
    if(data?.status!=='OK'||data.result?.length!==1||u?.handle?.toLowerCase()!==handle.toLowerCase())throw Error('Profile mismatch');
    return typeof u.organization==='string'&&u.organization.trim()===token;
  }
  // Inspect only the public English Affiliation cell, not a match anywhere in HTML.
  const title=/<title>\s*([A-Za-z0-9_]{1,32}) - AtCoder\s*<\/title>/i.exec(content);
  if(title?.[1].toLowerCase()!==handle.toLowerCase())throw Error('Profile mismatch');
  const affiliation=[...content.matchAll(/<tr>\s*<th class="no-break">Affiliation<\/th>\s*<td class="break-all">([^<]{0,512})<\/td>\s*<\/tr>/g)];
  return affiliation.length===1&&affiliation[0][1].trim()===token;
}
export async function serveBindingProof(req,env,session,storage,fetcher=fetch,reserve=reserveCfImport){
  const u=new URL(req.url);
  if(!bindingProofEnabled(env)||u.pathname!==BINDING_PROOF_ROUTE||u.search)return reply(404,{error:'not_found'});
  if(req.method!=='POST')return reply(405,{error:'method'},{Allow:'POST'});
  if(req.headers.get('Origin')!==env.APP_ORIGIN||!['same-origin',null].includes(req.headers.get('Sec-Fetch-Site')))return reply(403,{error:'origin'});
  if(!/^application\/json(?:\s*;\s*charset\s*=\s*utf-8)?$/i.test(req.headers.get('Content-Type')??''))return reply(415,{error:'content_type'});
  const actor=String(session?.github_id??'');
  if(!/^[1-9]\d{0,15}$/.test(actor))return reply(401,{error:'signed_out'});
  let q;try{q=JSON.parse(await readText(req.body,256));}catch{return reply(400,{error:'bad_request'});}
  if(!q||!isId(q.ticket)||!(Object.keys(q).length===1||Object.keys(q).length===2&&q.action==='manual'))return reply(400,{error:'bad_request'});
  const target=async()=>{
    const s=await storage.snapshot('Submissions',{bindingProof:q.ticket}), who=member(s.roster,actor);
    const b=Object.values(s.state.bindings??{}).find(x=>x?.id===q.ticket&&(x.status==='pending'||x.by===actor&&x.status==='approved'));
    if(!b||(b.by!==actor&&!['admin','owner'].includes(who.role)))return null;
    member(s.roster,b.by);
    return b;
  };
  try{
    const b=await target();
    if(!b)return reply(404,{error:'not_found'});
    if(!['cf','at'].includes(b.oj))return reply(422,{error:'manual_only'});
    if(q.action==='manual'){
      if(b.by!==actor||b.status!=='pending')return reply(404,{error:'not_found'});
      for(let i=0;i<3;i++){
        await storage.snapshot('Submissions',{proofFinalize:true});
        const result=await storage.approveBindingProof(b,true);
        if(result==='requested')return reply(200,{requested:true});
        if(result!=='retry')break;
      }
      return reply(409,{error:'binding_changed'});
    }
    if(b.status==='approved')return b.by===actor&&b.verificationSource==='public-profile'?reply(200,{matched:true,bound:true}):reply(409,{error:'binding_changed'});
    const age=Date.now()-Date.parse(b.at);
    if(!(age>=0&&age<=7*86400000))return reply(409,{error:'expired'});
    const budget=await reserve(env.DB,actor);
    if(!budget.allowed)return reply(429,{error:'rate_limited'},{'Retry-After':String(budget.retryAfter)});
    let matched;
    try{matched=await checkBindingField(b,fetcher);}
    catch(e){return e.limited?reply(429,{error:'rate_limited'},{'Retry-After':'30'}):reply(502,{error:'provider_unavailable'});}
    const fresh=await target();
    if(!fresh||fresh.by!==b.by||fresh.oj!==b.oj||fresh.handle!==b.handle||fresh.at!==b.at)return reply(409,{error:'binding_changed'});
    if(!matched||b.by!==actor)return reply(200,{matched,bound:false});
    // A reviewer observing a match cannot trigger an automatic binding for someone else.
    for(let i=0;i<3;i++){
      await storage.snapshot('Submissions',{proofFinalize:true});
      const result=await storage.approveBindingProof(b);
      if(result==='bound')return reply(200,{matched:true,bound:true});
      if(result==='claimed')return reply(200,{matched:true,bound:false,claimed:true});
      if(result==='changed')return reply(409,{error:'binding_changed'});
    }
    return reply(409,{error:'binding_changed'});
  }catch{return reply(503,{error:'unavailable'});}
}
