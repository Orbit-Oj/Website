import test from 'node:test';
import assert from 'node:assert/strict';
import {parseYbtPage,fetchYbtPage,serveYbtResults,reserveYbtImport} from '../auth-v2/staging/ybt-results.mjs';
import {empty,normalize,uuid} from '../lib/core.mjs';
const handle='Uid1234',actor='123',id=uuid();
const header='<tr><th>用户名</th><th>运行编号</th><th>题目号</th><th>评测结果 (以下信息点击展开)</th><th>语言</th><th>代码长度</th><th>提交时间</th></tr>';
const row=(user=handle,rid='44144377',result='通过',score=100,detail=true)=>`<tr><td><a href="userinfo.php?name=${user}">${user}</a></td><td>${rid}</td><td><a href="problem_show.php?pid=1001">1001</a></td><td onclick="hide('${rid}')"><strong><span>${result} </span>${score}分</strong>${detail?`<font><div id="${rid}" style="display:none"><strong>测试点1: <span>答案正确</span> 588KB 6MS<br>测试点2: <span>答案正确</span> 600KB 1MS<br></strong></div></font>`:''}</td><td>G++14</td><td>234B</td><td>2026-12-20 13:31:35</td></tr>`;
const next=(user=handle,cursor=20)=>`<a href="status.php?start=${cursor}&amp;showname=${user}&amp;showpid=&amp;showres=&amp;showlang=">下一页&gt;&gt;</a>`;
const page=(rows=row(),filter=handle,link=next())=>`<html><table><tr><td><input name="showname" value="${filter}"><table>${header}${rows}</table>${link}</td></tr></table></html>`;
const request=(cursor=0,requestId=uuid(),extra={})=>new Request('https://orbit.test/api/oj/ybt-results',{method:'POST',headers:{Origin:'https://orbit.test','Content-Type':'application/json'},body:JSON.stringify({id:requestId,cursor,...extra})});
const env={ORBIT_PREVIEW_STORAGE:'d1-durable',ORBIT_YBT_RESULT_SYNC:'enabled',APP_ORIGIN:'https://orbit.test',DB:{}};
function storage(binding=true){
  let state={...empty('Submissions'),bindings:binding?{[actor+':ybt']:{id,by:actor,oj:'ybt',status:'approved',ownershipVerified:true,handle}}:{}};
  return {get state(){return state},async snapshot(){return {head:'head',roster:{members:[{id:actor,role:'member',links:{}}]},state:structuredClone(state)}},async compareAndWrite(scope,head,files){state=JSON.parse(files['data/state.json']);return true}};
}
test('nested status table, valid filter, two public test points, correct Beijing timestamp and next offset',()=>{
  const parsed=parseYbtPage(page(),handle,0);
  assert.equal(parsed.next,20);
  assert.deepEqual(parsed.rows[0].points,[{index:1,result:'答案正确',memoryKb:588,timeMs:6},{index:2,result:'答案正确',memoryKb:600,timeMs:1}]);
  const normalized=normalize('ybt',handle,parsed.rows[0]);
  assert.equal(normalized.time,'2026-12-20T05:31:35.000Z');assert.equal(normalized.result,'AC');
  assert.equal(parsed.rows[0].score,100);
});
test('lost filter, mixed foreign row, changed pagination or mismatched detail are rejected',()=>{
  for(const html of [page(row(),'',''),page(row()+row('Uid777','44144378')),page(row(),handle,next('')),page(row(),handle,next(handle,40)),page(row().replace('id="44144377"','id="99"'))])
    assert.throws(()=>parseYbtPage(html,handle,0));
});
test('last and empty pages, unavailable points not fabricated, bad status scores rejected',()=>{
  const parsed=parseYbtPage(page(row(handle,'44144377','编译错误',0,false),handle,''),handle,0);
  assert.equal(parsed.next,null);assert.equal(parsed.rows[0].points,undefined);
  assert.equal(parseYbtPage(page('',handle,''),handle,0).rows.length,0);
  assert.throws(()=>parseYbtPage(page(row(handle,'44144377','通过',50)),handle,0));
});
test('fetch generates fixed official URL with bound UID and refuses redirects',async()=>{
  await fetchYbtPage(handle,20,async(u,o)=>{
    assert.equal(String(u),'https://ybt.ssoier.cn/status.php?start=20&showname=Uid1234&showpid=&showres=&showlang=');
    assert.equal(o.credentials,'omit');assert.equal(o.redirect,'manual');
    return new Response(page(row(),handle,''),{headers:{'Content-Type':'text/html'}});
  });
  await assert.rejects(fetchYbtPage(handle,0,async()=>new Response(null,{status:302,headers:{Location:'https://evil.test'}})));
});
test('trusted server imports per page, replays receipt, resumes cursor, never accepts caller identity or rows',async()=>{
  const s=storage(),key=uuid();let calls=0;
  const fetcher=async u=>{calls++;return new Response(page(row(),handle,u.searchParams.get('start')==='0'?next():''),{headers:{'Content-Type':'text/html'}})};
  const run=r=>serveYbtResults(r,env,{github_id:actor},s,fetcher,async()=>true);
  assert.equal((await run(request(40))).status,409);
  assert.equal((await run(request(0,uuid(),{handle:'Uid777'}))).status,400);
  const a=await run(request(0,key));assert.equal(a.status,200);assert.equal((await a.json()).next,20);
  assert.equal(s.state.records['ybt-44144377'].points.length,2);
  assert.equal(s.state.records['ybt-44144377'].archivedBy,actor);
  assert.equal((await run(request(0,key))).status,200);assert.equal(calls,1);
  const b=await run(request(20));assert.equal(b.status,200);assert.equal((await b.json()).next,null);
  assert.equal(Object.keys(s.state.records).length,1);assert.equal(calls,2);
});
test('no binding, rate limit, unsafe source, and lost filter stop before writing',async()=>{
  const blocked=()=>{throw Error('must not fetch')};
  assert.equal((await serveYbtResults(request(),env,{github_id:actor},storage(false),blocked,async()=>true)).status,403);
  const s=storage();
  assert.equal((await serveYbtResults(request(),env,{github_id:actor},s,blocked,async()=>false)).status,429);
  const r=await serveYbtResults(request(),env,{github_id:actor},s,async()=>new Response(page(row(),'',''),{headers:{'Content-Type':'text/html'}}),async()=>true);
  assert.equal(r.status,502);assert.equal((await r.json()).error,'filter_mismatch');assert.deepEqual(s.state.records,{});
});

test('read gateway exposes queried public YBT metadata and points to other members, not code or private legacy rows',async()=>{
  const {projectRecords}=await import('../auth-v2/gateway.mjs');
  const r={...normalize('ybt',handle,parseYbtPage(page(),handle,0).rows[0]),origin:'query',source:'private-code'};
  r.points[0].source='do not expose';
  const state={records:{[r.key]:r,'ybt-9':{...r,key:'ybt-9',origin:'self-file'}}};
  const got=projectRecords(state,{id:'99',role:'member',links:{}});
  assert.deepEqual(Object.keys(got.records),[r.key]);
  assert.equal(got.records[r.key].source,undefined);
  assert.equal(got.records[r.key].points[0].source,undefined);
  assert.equal(got.records[r.key].points[0].timeMs,6);
});

test('D1 SQL snapshot + CAS upserts, persisted cursor and six-second shared provider reservation',async t=>{
  let DatabaseSync;try{({DatabaseSync}=await import('node:sqlite'));}catch{t.skip('node:sqlite unavailable');return;}
  const {readFileSync}=await import('node:fs');
  const {createD1DurableStorage}=await import('../auth-v2/staging/clean-durable.mjs');
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  for(const m of ['0001_auth.sql','0004_clean_durable.sql','0012_ybt_result_sync.sql'])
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
  const settings={...env,DB:d1},fetcher=async()=>new Response(page(),{headers:{'Content-Type':'text/html'}});
  const r=await serveYbtResults(request(),settings,session,make(),fetcher,async()=>true);
  assert.equal(r.status,200);
  const rec=JSON.parse(db.prepare("SELECT payload FROM orbit_v2_live_items WHERE kind='records' AND key='ybt-44144377'").get().payload);
  assert.equal(rec.points.length,2);
  assert.equal(JSON.parse(db.prepare("SELECT payload FROM orbit_v2_live_items WHERE kind='sync' AND key='ybt:uid1234'").get().payload).next,20);
  assert.equal(await reserveYbtImport(d1,actor,100000),true);
  assert.equal(await reserveYbtImport(d1,'99',105999),false);
  assert.equal(await reserveYbtImport(d1,'99',106000),true);
});
