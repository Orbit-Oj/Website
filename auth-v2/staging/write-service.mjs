import {applyRequest,isId,packet,member} from '../../lib/core.mjs';

// This staging service does not issue credentials or expose a network route itself.
// session must be obtained by the authenticated server; no callers from browser JS.
const operations = {
  Submissions: new Set(['record','edit','practiceList','ownImport','import','sync','bind','review','unlink','topic','reply','lockTopic','event']),
  Mail: new Set(['key','send','read']),
};
const idSyntax=/^[1-9]\d{0,18}$/;
const status=(n,code,extra)=>({status:n,body:{...(code?{error:code}:{}),...extra}});
const plain=o=>o&&Object.getPrototypeOf(o)===Object.prototype;
const exactKeys=(o,list)=>plain(o)&&Object.keys(o).length===list.length&&list.every(k=>Object.hasOwn(o,k));

function allowFiles(scope,files,id){
  const paths=Object.keys(files);
  if(!paths.includes('data/state.json')||!paths.includes('audit/'+id+'.json'))return false;
  return paths.every(path=>{
    if(path==='data/state.json'||path==='audit/'+id+'.json')return typeof files[path]==='string';
    if(typeof files[path]!=='string')return false;
    if(scope==='Submissions')return /^code\/[0-9a-f-]{36}\.txt$/.test(path)&&isId(path.slice(5,-4));
    if(path==='mail/letters/'+id+'.json')return true;
    return /^mail\/users\/[1-9]\d{0,18}\/(?:[1-9]\d{0,18}|g-[a-f0-9-]{36})\/index\.json$/.test(path);
  });
}

/**
 * storage.snapshot(scope) yields {head, state, roster, mailAllowedIds}.
 * storage.compareAndWrite(scope,head,files) commits all files as an atomic,
 * non-forced fast-forward or returns false for a verified concurrent head change.
 * Both are server adapters using dedicated permissions; these are not user inputs.
 */
export async function executeOrbitWrite({session,body,storage,fetchRows,now=()=>new Date().toISOString()}){
  const actor=session?.id;
  if(typeof actor!=='string'||!idSyntax.test(actor))return status(401,'signed_out');
  if(!exactKeys(body,['scope','request'])||!Object.hasOwn(operations,body.scope))return status(400,'bad_request');
  const scope=body.scope, req=body.request;
  if(!exactKeys(req,['id','op','p'])||!isId(req.id)||!operations[scope].has(req.op)||!plain(req.p))return status(400,'bad_request');
  // Same serialized request bound as the legacy write path.
  try{packet(req)}catch{return status(400,'request_too_large')}
  let cached;
  const rows=(...args)=>{
    if(typeof fetchRows!=='function')throw new Error('Public result source not configured');
    return cached??=fetchRows(...args);
  };
  const time=now();
  try{
    for(let i=0;i<3;i++){
      const s=await storage.snapshot(scope);
      if(!s||typeof s.head!=='string'||!Array.isArray(s.roster?.members)||!plain(s.state?.done))return status(503,'unavailable');
      try{member(s.roster,actor)}catch{return status(403,'not_a_member')}
      // Mail has a separate grant. A roster role, including admin, never implies it.
      if(scope==='Mail'&&(!Array.isArray(s.mailAllowedIds)||!s.mailAllowedIds.includes(actor)))return status(403,'mail_not_granted');
      let result;
      try{result=await applyRequest({scope,roster:s.roster,state:s.state,actor,req,now:time,fetchRows:rows})}
      catch{return status(422,'operation_rejected')}
      if(result.duplicate)return status(200,null,{summary:result.summary});
      if(!allowFiles(scope,result.files,req.id))return status(503,'unavailable');
      const committed=await storage.compareAndWrite(scope,s.head,result.files);
      if(committed===true)return status(200,null,{summary:result.summary});
      if(committed!==false)return status(503,'unavailable');
    }
    return status(409,'state_changed');
  }catch{return status(503,'unavailable')}
}
