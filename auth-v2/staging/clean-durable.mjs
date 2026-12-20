import {isId, linksFor, member} from '../../lib/core.mjs';
import {approvedOwnCf,validCfCursor} from './cf-practice.mjs';
import {approvedOwnAt} from './at-results.mjs';
import {approvedOwnYbt,validYbtCursor,ybtSessionKey} from './ybt-results.mjs';

// Clean-write storage: normalized D1 tables, actor-scoped mail snapshots and replay receipts.
// A request-local instance receives only the verified internal session data from the Worker.
const kinds={Submissions:['records','done','sync','bindings','events','topics','practice'],Mail:['keys','threads','done']};
const discussionOps=new Set(['topic','reply','lockTopic']);
const writes={Submissions:new Set(['record','bind','review','unlink','sync','practiceList','topic','reply','lockTopic']),Mail:new Set(['key','send','read'])};
const roleNames=['member','admin','owner'];
const idSyntax=/^[1-9]\d{0,15}$/;
const headSyntax=/^[a-f0-9]{40}$/;
const threadSyntax=/^[dg]-[a-f0-9-]{3,48}$/;
const encoder=new TextEncoder();
const plain=x=>x!==null&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype;
const serial=x=>JSON.stringify(x);
const revision=()=>Array.from(crypto.getRandomValues(new Uint8Array(20)),b=>b.toString(16).padStart(2,'0')).join('');
const safeId=x=>typeof x==='string'&&idSyntax.test(x)&&Number.isSafeInteger(Number(x));
const safeKey=x=>typeof x==='string'&&/^[A-Za-z0-9:_-]{1,160}$/.test(x)&&!['__proto__','constructor','prototype'].includes(x);
const restrictedRole=(a,b)=>roleNames.includes(a)&&roleNames.includes(b)?roleNames[Math.min(roleNames.indexOf(a),roleNames.indexOf(b))]:null;
const check=(val)=>{if(!val)throw Error('Clean durable state unavailable');};
function isPath(scope,p,ticket) {
  if(p==='audit/'+ticket+'.json')return true;
  if(scope==='Submissions')return p.startsWith('code/')&&p.endsWith('.txt')&&isId(p.slice(5,-4));
  if(p==='mail/letters/'+ticket+'.json')return true;
  // The HTTP API derives these links from normalized indexes; no aggregate duplicate is stored.
  return /^mail\/users\/[1-9]\d{0,15}\/(?:[1-9]\d{0,15}|g-[a-f0-9-]{36})\/index\.json$/.test(p);
}
const guard='EXISTS(SELECT 1 FROM orbit_v2_live_heads WHERE scope=? AND revision=?)';

export function createD1DurableStorage({db,readRoster,mailGrants,session,memberPolicy=false}) {
  const actor=String(session?.github_id??'');
  const sessionHash=session?.session_hash;
  const sessionRole=session?.role;
  const sessionOK=()=>safeId(actor)&&typeof sessionHash==='string'&&/^[a-zA-Z0-9_-]{43}$/.test(sessionHash)&&roleNames.includes(sessionRole);
  const prepare=(q,...values)=>db.prepare(q).bind(...values);
  let baseline;
  async function snapshot(scope,intent={}) {
    check(Object.hasOwn(kinds,scope)&&sessionOK());
    const request=intent?.request, narrow=!!request&&isId(request.id)&&writes[scope].has(request.op);
    const isDiscussion=scope==='Submissions'&&narrow&&discussionOps.has(request.op);
    if(isDiscussion)check(memberPolicy);
    const topicId=isDiscussion?(request.op==='topic'?request.id:request.p?.topic):null;
    if(isDiscussion)check(isId(topicId));
    const cfSync=scope==='Submissions'&&narrow&&request.op==='sync';
    const cfIds=Array.isArray(intent.cfIds)?intent.cfIds:[];
    if(cfSync)check(cfIds.length<=20&&cfIds.every(id=>Number.isSafeInteger(id)&&id>0));
    const receipt=narrow?request.id:null, archive=scope==='Submissions'&&isId(intent?.archiveId)?'orbit-'+intent.archiveId:null;
    const lgTicket=scope==='Submissions'&&isId(intent?.luoguPractice)?intent.luoguPractice:null;
    const profileBindingsOnly=scope==='Submissions'&&intent?.profileBindingsOnly===true;
    const proofFinalize=scope==='Submissions'&&intent?.proofFinalize===true;
    const proofTicket=scope==='Submissions'&&isId(intent?.bindingProof)?intent.bindingProof:null;
    const mayReviewProof=memberPolicy?`(m.role IN ('admin','owner') OR (m.role='member' AND EXISTS(
      SELECT 1 FROM orbit_v2_member_permissions p JOIN orbit_v2_enrollment e ON e.github_id=p.github_id
      WHERE p.github_id=m.github_id AND p.special_admin=1 AND p.basic_access=1 AND e.state='approved')))`:
      "m.role IN ('admin','owner')";
    const atTicket=scope==='Submissions'&&isId(intent?.atResult)?intent.atResult:null;
    const atIds=Array.isArray(intent.atIds)?intent.atIds:[];
    if(atTicket)check(atIds.length<=20&&atIds.every(id=>Number.isSafeInteger(id)&&id>0));
    const ybtTicket=scope==='Submissions'&&isId(intent?.ybtResult)?intent.ybtResult:null;
    const ybtIds=Array.isArray(intent.ybtIds)?intent.ybtIds:[];
    if(ybtTicket)check(ybtIds.length<=20&&ybtIds.every(id=>typeof id==='string'&&/^[1-9]\d{0,17}$/.test(id)));
    const requestedThread=intent.thread??request?.p?.thread??'';
    const thread=scope==='Mail'?(threadSyntax.test(requestedThread)?requestedThread:(narrow?'':null)):null;
    // This batch pins authorization and data to one SQL snapshot. Pending content stays private.
    const auth=prepare(memberPolicy?`SELECT m.role AS db_role,
        CASE WHEN m.role='member' AND p.special_admin=1 AND e.state='approved' THEN 'admin' ELSE m.role END AS role,
        COALESCE(p.discussion_post,1) discuss,COALESCE(p.managed_mail,1) mail
      FROM orbit_v2_members m JOIN orbit_v2_sessions s ON s.github_id=m.github_id
      LEFT JOIN orbit_v2_member_permissions p ON p.github_id=m.github_id
      LEFT JOIN orbit_v2_enrollment e ON e.github_id=m.github_id
      WHERE m.github_id=? AND m.active=1 AND COALESCE(p.basic_access,1)=1 AND s.session_hash=? AND s.expires>unixepoch()`:
      `SELECT m.role,m.role AS db_role,1 AS discuss,1 AS mail FROM orbit_v2_members m JOIN orbit_v2_sessions s ON s.github_id=m.github_id
      WHERE m.github_id=? AND m.active=1 AND s.session_hash=? AND s.expires>unixepoch()`,Number(actor),sessionHash);
    const head=prepare('SELECT revision FROM orbit_v2_live_heads WHERE scope=?',scope);
    const itemQuery='SELECT kind,key,payload FROM orbit_v2_live_items WHERE scope=? AND ';
    const items=scope==='Mail'?
      prepare(itemQuery+`(kind='keys' OR (kind='done' AND ? IS NULL AND owner=?) OR (kind='done' AND key=?) OR (kind='threads' AND
        key IN (SELECT thread FROM orbit_v2_live_memberships WHERE github_id=? AND (? IS NULL OR thread=?))))`,scope,receipt,actor,receipt,actor,thread,thread):
      (profileBindingsOnly?prepare(itemQuery+"kind='bindings' AND key IN (?,?,?,?)",scope,...['cf','at','lg','ybt'].map(oj=>actor+':'+oj)):
        proofFinalize?prepare(itemQuery+"kind='bindings'",scope):proofTicket?prepare(itemQuery+`kind='bindings' AND json_extract(payload,'$.id')=? AND (json_extract(payload,'$.status')='pending' OR (json_extract(payload,'$.status')='approved' AND json_extract(payload,'$.by')=?)) AND
        (json_extract(payload,'$.by')=? OR EXISTS (SELECT 1 FROM orbit_v2_members m WHERE m.github_id=? AND m.active=1 AND ${mayReviewProof}))`,scope,proofTicket,actor,actor,Number(actor)):ybtTicket?prepare(itemQuery+`((kind='done' AND key=?) OR (kind='bindings' AND key=?) OR (kind='sync' AND owner=?) OR
        (kind='records' AND key IN (SELECT value FROM json_each(?))))`,scope,ybtTicket,actor+':ybt',actor,serial(ybtIds.map(x=>ybtSessionKey(actor,x)))):atTicket?prepare(itemQuery+`((kind='done' AND key=?) OR (kind='bindings' AND key=?) OR (kind='sync' AND owner=?) OR
        (kind='records' AND key IN (SELECT value FROM json_each(?))))`,scope,atTicket,actor+':at',actor,serial(atIds.map(x=>'at-'+x))):lgTicket?prepare(itemQuery+"((kind='done' AND key=?) OR (kind IN ('bindings','practice') AND key=?))",scope,lgTicket,actor+':lg'):archive?prepare(itemQuery+"kind='records' AND key=?",scope,archive):cfSync?prepare(itemQuery+`((kind='done' AND key=?) OR (kind='bindings' AND key=?)
        OR (kind='sync' AND owner=?) OR (kind='records' AND key IN (SELECT value FROM json_each(?))))`,scope,receipt,actor+':cf',actor,serial(cfIds.map(id=>'cf-'+id))):isDiscussion?prepare(itemQuery+
        "((kind='done' AND key=?) OR (kind='topics' AND key=?))",scope,receipt,topicId):narrow?prepare(itemQuery+`((kind='done' AND key=?) OR (kind='records' AND key=?) OR (kind='bindings' AND ?<>'record'))`,scope,receipt,'orbit-'+receipt,request.op):
        prepare(itemQuery+`kind<>'done'`,scope));
    const msgs=scope==='Mail'?prepare(`SELECT x.thread,x.id,x.author,x.time,x.seq FROM orbit_v2_live_memberships m
       JOIN orbit_v2_live_messages x ON x.thread=m.thread WHERE m.github_id=? AND (? IS NULL OR m.thread=?) ORDER BY x.thread,x.seq`,actor,thread,thread):null;
    const [result,raw,grants]=await Promise.all([db.batch(msgs?[auth,head,items,msgs]:[auth,head,items]),readRoster(),scope==='Mail'?mailGrants():[]]);
    const live=result[0].results[0];
    const authRole=restrictedRole(sessionRole,live?.role), current=result[1].results[0]?.revision;
    check(authRole&&headSyntax.test(current)&&Array.isArray(raw?.members)&&Array.isArray(grants));
    if(scope==='Mail')check(live.mail===1);
    if(isDiscussion)check(live.discuss===1);
    const roster={members:raw.members.filter(m=>m&&safeId(m.id)&&m.active!==0&&m.active!==false)
      .map(m=>m.id===actor?{...m,role:restrictedRole(authRole,m.role)}:m)};
    const caller=member(roster,actor);
    // Recipients and their public keys must be both enrolled in OAuth and explicitly granted Mail.
    let allowed=[];
    if(scope==='Mail') {
      const valid=grants.filter(safeId);
      if(valid.length) {
        const enrolled=await prepare(`SELECT CAST(github_id AS TEXT) AS id FROM orbit_v2_members WHERE active=1 AND github_id IN
          (SELECT CAST(value AS INTEGER) FROM json_each(?))`,serial(valid)).all();
        allowed=enrolled.results.map(x=>x.id).filter(id=>{try {return !!member(roster,id);}catch{return false;}});
      }
      check(allowed.includes(actor));
    }
    const state=Object.fromEntries(kinds[scope].map(k=>[k,{}]));
    for(const {kind,key,payload} of result[2].results) {
      check(Object.hasOwn(state,kind)&&safeKey(key));
      if(scope==='Mail'&&kind==='keys'&&!allowed.includes(key))continue;
      state[kind][key]=JSON.parse(payload);
      if(kind==='threads')state[kind][key].messages=[];
    }
    for(const m of result[3]?.results??[]){
      check(Object.hasOwn(state.threads,m.thread));
      state.threads[m.thread].messages.push({id:m.id,by:m.author,at:m.time,seq:m.seq});
    }
    baseline=profileBindingsOnly?undefined:{scope,head:current,state:structuredClone(state),actorRole:caller.role,roster,proofFinalize,authRole:live.db_role,allowed,topicId};
    return {head:current,state,roster,mailAllowedIds:allowed};
  }
  async function compareAndWrite(scope,head,files) {
    const old=baseline;
    check(old?.scope===scope&&old.head===head&&headSyntax.test(head)&&plain(files)&&typeof files['data/state.json']==='string');
    const paths=Object.keys(files).filter(p=>p!=='data/state.json'), tickets=paths.filter(p=>p.startsWith('audit/'));
    check(tickets.length===1&&paths.length<=48);
    const ticket=tickets[0].slice(6,-5);check(isId(ticket)&&paths.every(p=>isPath(scope,p,ticket)&&typeof files[p]==='string'));
    const audit=JSON.parse(files[tickets[0]]), {op}=audit;
    check(audit.actor===actor&&writes[scope].has(op));
    const state=JSON.parse(files['data/state.json']);check(plain(state)&&plain(state.done)&&Object.hasOwn(state.done,ticket)&&state.done[ticket].actor===actor);
    const authorizedKinds=scope==='Mail'?(op==='key'?['done','keys']:['done','threads']):(op==='record'?['done','records']:op==='sync'?['done','records','sync']:op==='practiceList'?['done','practice']:discussionOps.has(op)?['done','topics']:['done','bindings']);
    const atSync=op==='sync'&&audit.source==='atcoder-public-result';
    const ybtSync=op==='sync'&&audit.source==='ybt-session-result';
    const external=op==='sync'?(ybtSync?approvedOwnYbt(old.state,actor):atSync?approvedOwnAt(old.state,actor):approvedOwnCf(old.state,actor)):null;
    const source=ybtSync?'ybt':atSync?'at':'cf';
    if(ybtSync)check(state.done[ticket].source===audit.source);
    if(op==='sync')check(external&&isId(external.id));
    const next=revision(), statements=[];
    const append=(q,...b)=>statements.push(prepare(q,...b));
    const recipients=[];
    for(const k of kinds[scope]){
      const before=old.state[k],after=state[k];check(plain(before)&&plain(after));
      check(Object.keys(before).every(key=>Object.hasOwn(after,key)));
      for(const [key,value] of Object.entries(after)){
        check(safeKey(key));
        const prior=Object.hasOwn(before,key)?before[key]:null;
        let payload=serial(value), previous=serial(prior), owner='';
        if(payload===previous)continue;
        check(authorizedKinds.includes(k));
        if(k==='done'){check(key===ticket&&prior===null&&value.actor===actor&&value.op===op);owner=actor;}
        if(k==='keys'){check(key===actor&&prior===null&&typeof value==='string');owner=actor;}
        if(k==='records'){
          if(op==='sync')check((ybtSync?key.startsWith('ybt-'+actor+'-')&&/^[1-9]\d{0,17}$/.test(key.slice(('ybt-'+actor+'-').length)):key.startsWith(source+'-')&&/^[1-9]\d{0,15}$/.test(key.slice(source.length+1)))&&value.key===key&&value.oj===source&&value.handle===external.handle&&value.origin===(ybtSync?'ybt-session':'query')&&value.archivedBy===actor&&
            !Object.hasOwn(value,'source')&&(!prior||prior.archivedBy===actor&&prior.handle.toLowerCase()===external.handle.toLowerCase()));
          else check(key==='orbit-'+ticket&&prior===null&&value.by===actor&&value.source==='code/'+ticket+'.txt');
          owner=actor;
        }
        if(k==='sync'){check(op==='sync'&&key===source+':'+external.handle.toLowerCase()&&value.oj===source&&value.handle===external.handle&&
          (value.next===null||!atSync&&(ybtSync?validYbtCursor(value.next):validCfCursor(value.next))&&value.next>0)&&Number.isSafeInteger(value.count)&&value.count>=0&&value.count<=20);if(ybtSync)check(value.binding===external.id&&Number.isSafeInteger(value.day)&&value.day>=0&&Number.isSafeInteger(value.used)&&value.used>=1&&value.used<=100);owner=actor;}
        if(k==='practice'){
          const binding=old.state.bindings[actor+':lg'];
          check(key===actor+':lg'&&value.origin==='luogu-public-practice'&&audit.source===value.origin&&
            state.done[ticket].source===value.origin&&binding?.by===actor&&binding.status==='approved'&&
            value.handle===binding.handle&&Array.isArray(value.passed)&&Array.isArray(value.attempted));
          owner=actor;
        }
        if(k==='topics'){
          check(memberPolicy&&key===old.topicId&&isId(key)&&value.id===key&&Array.isArray(value.replies));
          if(op==='topic')check(key===ticket&&prior===null&&value.by===actor&&value.replies.length===0);
          else if(op==='reply')check(prior&&prior.locked!==true&&value.by===prior.by&&value.replies.length===prior.replies.length+1&&
            prior.replies.every((r,i)=>serial(value.replies[i])===serial(r))&&value.replies.at(-1)?.id===ticket&&value.replies.at(-1)?.by===actor);
          else check(op==='lockTopic'&&prior&&value.by===prior.by&&typeof value.locked==='boolean'&&serial(prior.replies)===serial(value.replies));
          owner=value.by;
        }
        if(k==='threads'){
          const ids=value.ids;
          check(threadSyntax.test(key)&&Array.isArray(ids)&&ids.includes(actor)&&ids.length>=2&&ids.length<=16&&ids.every(safeId)&&new Set(ids).size===ids.length);
          check(!prior||serial(prior.ids)===serial(ids));
          for(const who of ids)if(!prior)append(`INSERT INTO orbit_v2_live_memberships(thread,github_id) SELECT ?,? WHERE ${guard}`,key,who,scope,next);
          const oldMessages=prior?.messages??[];
          check(Array.isArray(value.messages)&&oldMessages.every((m,i)=>serial(value.messages[i])===serial(m)));
          const changed=value.messages.slice(oldMessages.length);
          check(changed.length===(op==='send'?1:0));
          if(op==='send'){
            check(ids.every(w=>old.allowed.includes(w)));recipients.push(...ids);
            const m=changed[0];check(m.id===ticket&&m.by===actor&&m.seq===oldMessages.length+1&&typeof m.at==='string');
            append(`INSERT INTO orbit_v2_live_messages(thread,seq,id,author,time) SELECT ?,?,?,?,? WHERE ${guard}`,key,m.seq,m.id,m.by,m.at,scope,next);
          }
          payload=serial({ids,read:value.read});previous=prior?serial({ids:prior.ids,read:prior.read}):'null';
          if(payload===previous)continue;
        }
        check(typeof payload==='string'&&encoder.encode(payload).length<=131072);
        append(`INSERT INTO orbit_v2_live_items(scope,kind,key,owner,payload) SELECT ?,?,?,?,? WHERE ${guard}
          ON CONFLICT(scope,kind,key) DO UPDATE SET owner=excluded.owner,payload=excluded.payload`,scope,k,key,owner,payload,scope,next);
      }
    }
    check(op!=='send'||recipients.length>=2&&recipients.length<=16);
    check(!['review','lockTopic'].includes(op)||['admin','owner'].includes(old.actorRole));
    for(const p of paths.filter(p=>!p.startsWith('mail/users/'))){
      check(encoder.encode(files[p]).length<=131072);
      if(scope==='Submissions'&&p.startsWith('code/'))check(op==='record'&&p==='code/'+ticket+'.txt');
      if(scope==='Mail'&&p.startsWith('mail/letters/'))check(op==='send');
      append(`INSERT INTO orbit_v2_live_files(scope,path,data) SELECT ?,?,? WHERE ${guard}`,scope,p,files[p],scope,next);
    }
    check(statements.length>0&&statements.length<=48);
    // The just-minted revision guards every data statement. A stale base or revoked/expired actor
    // changes no rows; a late SQL constraint failure rolls back the full batch, including the CAS.
    const gate=prepare(`UPDATE orbit_v2_live_heads SET revision=? WHERE scope=? AND revision=?
      AND EXISTS(SELECT 1 FROM orbit_v2_sessions s JOIN orbit_v2_members m ON m.github_id=s.github_id
        WHERE s.session_hash=? AND s.github_id=? AND s.expires>unixepoch() AND m.active=1 AND m.role=?)
      AND NOT EXISTS(SELECT 1 FROM json_each(?) j WHERE NOT EXISTS(
        SELECT 1 FROM orbit_v2_members m WHERE m.github_id=CAST(j.value AS INTEGER) AND m.active=1))`,next,scope,head,sessionHash,Number(actor),old.authRole,serial(recipients));
    const result=await db.batch([gate,...statements]);
    return result[0].meta.changes===1;
  }
  // Only the proof route calls this after a fresh upstream match or an explicit manual request.
  async function approveBindingProof(proof, manual=false) {
    const old=baseline;
    check(old?.scope==='Submissions'&&old.proofFinalize&&proof?.by===actor&&isId(proof.id)&&['cf','at'].includes(proof.oj));
    const key=actor+':'+proof.oj,b=old.state.bindings[key];
    if(!b||b.id!==proof.id||b.handle!==proof.handle||b.at!==proof.at||b.by!==actor)return 'changed';
    if(b.status==='approved')return 'bound';
    if(b.status!=='pending')return 'changed';
    if(manual&&b.manualRequested===true)return 'requested';
    if(!manual&&old.roster.members.some(user=>user.id!==actor&&linksFor(user,old.state)[b.oj]?.toLowerCase()===b.handle.toLowerCase()))return 'claimed';
    const time=new Date().toISOString(), next=revision(), audit=crypto.randomUUID();
    const updated=manual?{...b,manualRequested:true}:{...b,status:'approved',reviewed:time,ownershipVerified:true,verificationSource:'public-profile'};
    const gate=prepare(`UPDATE orbit_v2_live_heads SET revision=? WHERE scope='Submissions' AND revision=?
      AND EXISTS(SELECT 1 FROM orbit_v2_sessions s JOIN orbit_v2_members m ON m.github_id=s.github_id
        WHERE s.session_hash=? AND s.github_id=? AND s.expires>unixepoch() AND m.active=1 AND m.role=?)`,
      next,old.head,sessionHash,Number(actor),old.authRole);
    const save=prepare(`UPDATE orbit_v2_live_items SET payload=? WHERE scope='Submissions' AND kind='bindings' AND key=? AND ${guard}`,serial(updated),key,'Submissions',next);
    const log=prepare(`INSERT INTO orbit_v2_live_files(scope,path,data) SELECT 'Submissions',?,? WHERE ${guard}`,
      'audit/'+audit+'.json',serial({op:manual?'manualProofRequest':'publicProfileBinding',actor,ticket:b.id,oj:b.oj,at:time}),'Submissions',next);
    const result=await db.batch([gate,save,log]);
    return result[0].meta.changes===1?(manual?'requested':'bound'):'retry';
  }
  async function readMailLetter(head,id) {
    check(sessionOK()&&headSyntax.test(head)&&isId(id)&&baseline?.head===head&&baseline.scope==='Mail'&&baseline.allowed.includes(actor));
    const r=await prepare(`SELECT f.data FROM orbit_v2_live_files f JOIN orbit_v2_live_messages x ON x.id=?
      JOIN orbit_v2_live_memberships p ON p.thread=x.thread AND p.github_id=?
      WHERE f.scope='Mail' AND f.path=? AND ${guard} AND EXISTS
       (SELECT 1 FROM orbit_v2_sessions s JOIN orbit_v2_members m ON m.github_id=s.github_id
        WHERE s.session_hash=? AND s.github_id=? AND s.expires>unixepoch() AND m.active=1)`,id,actor,'mail/letters/'+id+'.json','Mail',head,sessionHash,Number(actor)).first();
    check(r&&(await mailGrants()).includes(actor));
    const b=JSON.parse(r.data), wrapped=plain(b.wrapped)&&Object.hasOwn(b.wrapped,actor)?b.wrapped[actor]:null;
    check(typeof wrapped==='string'&&typeof b.body==='string'&&typeof b.iv==='string');
    return {wrapped:{[actor]:wrapped},body:b.body,iv:b.iv};
  }
  async function readArchiveSource(head,id) {
    check(sessionOK()&&headSyntax.test(head)&&isId(id)&&baseline?.head===head&&baseline.scope==='Submissions');
    const path='code/'+id+'.txt', key='orbit-'+id;
    const r=await prepare(`SELECT f.data FROM orbit_v2_live_files f JOIN orbit_v2_live_items i
      ON i.scope=f.scope AND i.kind='records' AND i.key=?
      WHERE f.scope='Submissions' AND f.path=? AND json_extract(i.payload,'$.source')=f.path
       AND json_extract(i.payload,'$.oj')='orbit' AND
       (json_extract(i.payload,'$.visibility')='group' OR i.owner=?) AND ${guard} AND EXISTS
       (SELECT 1 FROM orbit_v2_sessions s JOIN orbit_v2_members m ON m.github_id=s.github_id
        WHERE s.session_hash=? AND s.github_id=? AND s.expires>unixepoch() AND m.active=1)`,key,path,actor,'Submissions',head,sessionHash,Number(actor)).first();
    check(r&&typeof r.data==='string');return r.data;
  }
  return {snapshot,compareAndWrite,approveBindingProof,readMailLetter,readArchiveSource};
}
