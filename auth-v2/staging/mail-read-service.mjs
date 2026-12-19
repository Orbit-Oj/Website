import {member,isId} from '../../lib/core.mjs';

// Not exposed as a network route. The server picks the account, membership,
// explicitly granted Mail IDs, and a private repository reader.
const idSyntax=/^[1-9]\d{0,18}$/;
const threadSyntax=/^[dg]-[a-f0-9-]{3,48}$/;
const object=o=>o&&typeof o==='object'&&!Array.isArray(o);
const own=(o,k)=>object(o)&&Object.hasOwn(o,k)?o[k]:undefined;
const out=(status,body)=>({status,body});
function actorFor(session,roster,mailGrants){
  if(typeof session?.id!=='string'||!idSyntax.test(session.id))return null;
  try{member(roster,session.id)}catch{return null}
  return Array.isArray(mailGrants)&&mailGrants.includes(session.id)?session.id:null;
}
export function readMyMailIndex({session,roster,mailGrants,state}){
  if(!session)return out(401,{error:'signed_out'});
  const actor=actorFor(session,roster,mailGrants);
  if(!actor)return out(403,{error:'mail_not_granted'});
  if(!object(state?.threads)||!object(state?.keys)||!object(state?.done))return out(503,{error:'unavailable'});
  const keys={}, threads={}, done={};
  // Public encryption keys, limited to current members who have their own Mail grant.
  for(const id of mailGrants){
    if(typeof id!=='string'||!idSyntax.test(id))continue;
    try{member(roster,id)}catch{continue}
    const pub=own(state.keys,id);
    if(typeof pub==='string')keys[id]=pub;
  }
  for(const [name,t] of Object.entries(state.threads)){
    if(!threadSyntax.test(name)||!Array.isArray(t?.ids)||!t.ids.includes(actor)||!Array.isArray(t.messages))continue;
    const ids=t.ids.filter(id=>typeof id==='string'&&idSyntax.test(id));
    const read=Object.fromEntries(ids.flatMap(id=>Number.isSafeInteger(own(t.read,id))?[[id,t.read[id]]]:[]));
    const messages=t.messages.filter(m=>m&&isId(m.id)&&ids.includes(m.by)&&typeof m.at==='string'&&Number.isSafeInteger(m.seq))
      .map(({id,by,at,seq})=>({id,by,at,seq}));
    threads[name]={ids,read,messages};
  }
  for(const [id,rec] of Object.entries(state.done)){
    if(isId(id)&&rec?.actor===actor&&typeof rec.summary==='string')done[id]={summary:rec.summary};
  }
  return out(200,{keys,threads,done});
}
export async function readMyMailLetter({session,roster,mailGrants,state,thread,id,readPrivateLetter}){
  if(!session)return out(401,{error:'signed_out'});
  const actor=actorFor(session,roster,mailGrants);
  if(!actor)return out(403,{error:'mail_not_granted'});
  // Missing and other members' letters deliberately look the same.
  if(typeof thread!=='string'||!threadSyntax.test(thread)||!isId(id))return out(404,{error:'not_found'});
  const t=own(state?.threads,thread);
  if(!Array.isArray(t?.ids)||!t.ids.includes(actor)||!Array.isArray(t.messages)||!t.messages.some(m=>m?.id===id))return out(404,{error:'not_found'});
  try{
    const box=await readPrivateLetter('mail/letters/'+id+'.json');
    const wrapped=own(box?.wrapped,actor);
    if(typeof wrapped!=='string'||typeof box?.body!=='string'||typeof box?.iv!=='string')return out(503,{error:'unavailable'});
    return out(200,{wrapped:{[actor]:wrapped},body:box.body,iv:box.iv});
  }catch{return out(503,{error:'unavailable'})}
}
