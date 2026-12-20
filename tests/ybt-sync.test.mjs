import test from 'node:test';
import assert from 'node:assert/strict';
import {serveYbtResults,validateYbtSessionPage,ybtSessionKey} from '../auth-v2/staging/ybt-results.mjs';
import {empty,normalize,uuid} from '../lib/core.mjs';
const actor='123',handle='Uid1234',id=uuid(),now=Date.parse('2026-12-20T05:42:00Z');
const sample={uid:handle,rid:'44144377',task:'1001',result:'通过',language:'G++14',time:'2026-12-20T13:31:35+08:00',score:100,points:[{index:1,result:'答案正确',memoryKb:588,timeMs:6},{index:2,result:'答案正确',memoryKb:600,timeMs:1}]};
const payload=(cursor=0,next=20,rows=[sample],requestId=uuid())=>({id:requestId,handle,cursor,next,rows});
const request=q=>new Request('https://orbit.test/api/oj/ybt-results',{method:'POST',headers:{Origin:'https://orbit.test','Content-Type':'application/json'},body:JSON.stringify(q)});
const env={ORBIT_PREVIEW_STORAGE:'d1-durable',APP_ORIGIN:'https://orbit.test',DB:{}};
function storage(binding=true){
  let state={...empty('Submissions'),bindings:binding?{[actor+':ybt']:{id,by:actor,oj:'ybt',status:'approved',ownershipVerified:true,handle}}:{}};
  return {get state(){return state},async snapshot(){return {head:'head',roster:{members:[{id:actor,role:'member',links:{}}]},state:structuredClone(state)}},async compareAndWrite(scope,head,files){state=JSON.parse(files['data/state.json']);return true}};
}
test('validate only known metadata, test points and China time',()=>{
  const rows=validateYbtSessionPage(payload(),now),row=normalize('ybt',handle,rows[0]);
  assert.equal(row.time,'2026-12-20T05:31:35.000Z');assert.equal(row.result,'AC');assert.equal(row.points[0].memoryKb,588);
  assert.throws(()=>validateYbtSessionPage(payload(0,20,[{...sample,uid:'Uid999'}]),now));
  assert.throws(()=>validateYbtSessionPage(payload(0,20,[{...sample,source:'private'}]),now));
  assert.throws(()=>validateYbtSessionPage(payload(0,20,[{...sample,score:50}]),now));
  assert.throws(()=>validateYbtSessionPage(payload(0,40),now));
  assert.throws(()=>validateYbtSessionPage(payload(0,20,[sample,sample]),now));
  assert.throws(()=>validateYbtSessionPage({...payload(),token:'never accept'},now));
});
test('actor-isolated storage, per-page replay and resume; a browser cannot claim server-verified records',async()=>{
  const s=storage(),key=uuid(),p=payload(0,20,[sample],key);let at=now;
  const run=q=>serveYbtResults(request(q),env,{github_id:actor},s,()=>at);
  assert.equal((await run(payload(40,null))).status,409);
  const a=await run(p);assert.equal(a.status,200);assert.equal((await a.json()).next,20);
  const recordKey=ybtSessionKey(actor,sample.rid),record=s.state.records[recordKey];
  assert.equal(record.points.length,2);assert.equal(record.archivedBy,actor);assert.equal(record.origin,'ybt-session');
  assert.equal(s.state.records['ybt-'+sample.rid],undefined);
  assert.equal((await run(p)).status,200);
  assert.equal((await run({...p,rows:[{...sample,score:99,result:'未通过'}]})).status,409);
  assert.equal((await run(payload(20,null))).status,429);
  at+=6500;
  const b=await run(payload(20,null));assert.equal(b.status,200);assert.equal((await b.json()).next,null);
  assert.equal(Object.keys(s.state.records).length,1);
});
test('no binding, changed binding, and bad row fail before any write',async()=>{
  const run=(s,q)=>serveYbtResults(request(q),env,{github_id:actor},s,()=>now);
  assert.equal((await run(storage(false),payload())).status,403);
  const s=storage();
  assert.equal((await run(s,payload(0,null,[{...sample,uid:'Uid999'}]))).status,400);
  const wrong={...payload(),handle:'Uid999',rows:[{...sample,uid:'Uid999'}]};
  assert.equal((await run(s,wrong)).status,403);assert.deepEqual(s.state.records,{});
});
test('read gateway exposes local-session metadata and points to other members, never source or private legacy rows',async()=>{
  const {projectRecords}=await import('../auth-v2/gateway.mjs');
  const r={...normalize('ybt',handle,validateYbtSessionPage(payload(),now)[0]),origin:'ybt-session',source:'private-code'};
  r.points=structuredClone(r.points);r.points[0].source='do not expose';
  const state={records:{[r.key]:r,'ybt-9':{...r,key:'ybt-9',origin:'self-file'}}};
  const got=projectRecords(state,{id:'99',role:'member',links:{}});
  assert.deepEqual(Object.keys(got.records),[r.key]);assert.equal(got.records[r.key].source,undefined);
  assert.equal(got.records[r.key].points[0].source,undefined);assert.equal(got.records[r.key].points[0].timeMs,6);
});
test('real D1 SQL snapshot + CAS upserts, persisted cursor, replay and rate limit; no new migration needed',async t=>{
  let DatabaseSync;try{({DatabaseSync}=await import('node:sqlite'));}catch{t.skip('node:sqlite unavailable');return;}
  const {readFileSync}=await import('node:fs');
  const {createD1DurableStorage}=await import('../auth-v2/staging/clean-durable.mjs');
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  for(const m of ['0001_auth.sql','0004_clean_durable.sql'])
    db.exec(readFileSync(new URL('../auth-v2/migrations/'+m,import.meta.url),'utf8'));
  db.exec("INSERT INTO orbit_v2_members VALUES (123,'member',1),(99,'member',1)");
  const session={github_id:actor,session_hash:'a'.repeat(43),role:'member'};
  db.prepare('INSERT INTO orbit_v2_sessions VALUES (?,?,?,?)').run(session.session_hash,+actor,'fixture',Math.floor(Date.now()/1000)+3600);
  db.prepare('INSERT INTO orbit_v2_live_items VALUES (?,?,?,?,?)').run('Submissions','bindings',actor+':ybt',actor,JSON.stringify({id,by:actor,oj:'ybt',status:'approved',ownershipVerified:true,handle}));
  const d1={prepare(sql){return {bind(...args){return {sql,args};},sql,args:[]};},async batch(statements){
    db.exec('BEGIN');try{
      const result=statements.map(({sql,args})=>{
        const stmt=db.prepare(sql);
        if(/^\s*SELECT/i.test(sql))return {results:stmt.all(...args),meta:{changes:0}};
        return {results:[],meta:{changes:Number(stmt.run(...args).changes)}};
      });db.exec('COMMIT');return result;
    }catch(e){db.exec('ROLLBACK');throw e;}
  }};
  const roster={members:[{id:actor,role:'member',links:{}},{id:'99',role:'member',links:{}}]};
  const make=()=>createD1DurableStorage({db:d1,readRoster:async()=>roster,mailGrants:async()=>[],session});
  const settings={...env,DB:d1},q=payload(),run=(p,at)=>serveYbtResults(request(p),settings,session,make(),()=>at);
  assert.equal((await run(q,now)).status,200);
  const rec=JSON.parse(db.prepare("SELECT payload FROM orbit_v2_live_items WHERE kind='records' AND key=?").get(ybtSessionKey(actor,sample.rid)).payload);
  assert.equal(rec.points.length,2);assert.equal(rec.origin,'ybt-session');
  assert.equal(JSON.parse(db.prepare("SELECT payload FROM orbit_v2_live_items WHERE kind='sync' AND key='ybt:uid1234'").get().payload).next,20);
  assert.equal((await run(q,now)).status,200);
  assert.equal((await run(payload(20,null),now+4999)).status,429);
  assert.equal((await run(payload(20,null),now+6500)).status,200);
});
