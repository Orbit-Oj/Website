import {readFileSync as read} from 'node:fs'
import vm from 'node:vm'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
const {parseHTML}=createRequire(import.meta.url)('linkedom')
const source=file=>read('helper-092/'+file,'utf8')
const handle='Uid1234',filter='sample_user',status='https://ybt.ssoier.cn/status.php?'
const uri=(n,alias=filter)=>status+new URLSearchParams({start:n,showname:alias,showpid:'',showres:'',showlang:''})
const render=(n,foreign=false,logged=true)=>{
 const rid=20200-n
 const {document}=parseHTML('<html><body>'+(logged?'<nav><a href="userinfo.php?name='+handle+'">'+filter+'</a><a href="logout.php">退出</a></nav>':'')+'<form><input name="showname" value="'+filter+'"></form><table><tr><th>用户名</th><th>运行编号</th><th>题目号</th><th>评测结果</th><th>语言</th><th>代码长度</th><th>提交时间</th></tr><tr><td><a href="userinfo.php?name='+(foreign?'Uid999':handle)+'">'+filter+'</a></td><td>'+rid+'</td><td>1001</td><td>通过 100分<div id="'+rid+'">测试点1: 答案正确 100KB 6MS<br>测试点2: 答案正确 201KB 8MS</div></td><td>G++14</td><td>134B</td><td>2026-12-15 13:14:15</td></tr></table>'+(n<40?'<a href="'+uri(n+20)+'">下一页&gt;&gt;</a>':'')+'</body></html>')
 for(const t of document.querySelectorAll('table'))t.rows=t.querySelectorAll('tr')
 for(const r of document.querySelectorAll('tr'))r.cells=r.querySelectorAll('td,th')
 return document
}
const parser=vm.runInNewContext(source('ybt-visible.js')+';ybtSessionPage',{URL,URLSearchParams})
const parse=(n,foreign,logged)=>parser(render(n,foreign,logged),uri(n),handle,filter,n)
assert.equal(parse(0,true).code,'filter_mismatch')
assert.equal(parse(0,false,false).code,'login_required')
assert.equal(parse(0).rows[0].points[1].timeMs,8)
assert.equal(parse(40).next,null)
let worker,active,clock=100000,timeouts=[],bad=false
const noop={addListener:()=>{}},log=[],store={}
const sender={id:'id',url:'https://orbit-oj-auth-lab.pages.dev/app#orbit-ybt-scan',frameId:0,tab:{id:35,windowId:2}}
const chrome={storage:{session:{async get(k){return {[k]:store[k]}},async set(v){Object.assign(store,v)},async remove(k){delete store[k]}}},
 runtime:{id:sender.id,onMessage:{addListener(fn){worker=fn}},sendMessage:m=>new Promise(ok=>worker(m,sender,ok))},
 tabs:{onUpdated:noop,onRemoved:noop,async query(){return [{id:4,status:'complete'}]},async create(){return active={id:7,url:'about:blank',status:'complete',active:false}},
 async get(){return active},async remove(){active=null},async update(id,{url}){active.url=url;log.push({url,clock})},
 async sendMessage(id,m){if(m.type==='ybtMenu')return {alias:filter};return parse(m.cursor,bad)}
 }}
const bg=source('background.js').replace(/^import .*$/gm,'')
vm.runInNewContext(bg,{chrome,crypto,URL,URLSearchParams,Date:{now:()=>clock},setTimeout:(fn,n)=>{clock+=n;queueMicrotask(fn)}})
const {document,window}=parseHTML('<html><body></body></html>')
let shadow
const create=document.createElement.bind(document)
document.createElement=(...args)=>{const el=create(...args);if(args[0]==='div'){const fn=el.attachShadow.bind(el);el.attachShadow=opts=>shadow=fn(opts)}return el}
const code=read((process.argv[2]||'checked-dist')+'/_worker.js','utf8')+'\nexport {serveYbtResults,fetchAtResults,fetchCfPractice,projectRecords};'
const {serveYbtResults,fetchAtResults,fetchCfPractice,projectRecords}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))
let uidCheck='42',allow=true,drop=false,switched=false,cap=true
const origin='https://orbit-oj-auth-lab.pages.dev'
const binding={id:crypto.randomUUID(),handle,status:'approved',ownershipVerified:true,oj:'ybt',by:'42'}
const roster={members:[{id:'42',role:'member',login:'tester',links:{}}]}
let data={records:{},bindings:{'42:ybt':binding},done:{},sync:{},practice:{}}
const storage={async snapshot(){return {state:data,roster,head:'x'}},async compareAndWrite(scope,head,files){data=JSON.parse(files['data/state.json']);return true}}
let posted=[]
const fetch=async(path,options)=>{
 assert.equal(options.credentials,'same-origin')
 if(path==='/api/oj/profile')return Response.json({me:{id:uidCheck,links:{ybt:handle}},capabilities:{ybtResults:cap}})
 assert.equal(path,'/api/oj/ybt-results')
 const body=JSON.parse(options.body);posted.push(body)
 assert.equal(JSON.stringify(body).includes('points'),false)
 assert.equal(JSON.stringify(body).includes(filter),false)
 const request=new Request(origin+path,{method:options.method,headers:{...options.headers,Origin:origin},body:options.body})
 const r=await serveYbtResults(request,{APP_ORIGIN:origin,ORBIT_PREVIEW_STORAGE:'d1-durable'},{github_id:42},storage,()=>Date.UTC(2026,11,21)+clock)
 if(switched)uidCheck='43'
 if(drop){drop=false;throw Error('response lost')}
 return r
}
vm.runInNewContext(source('scan.js'),{window,document,top:window,location:new URL(sender.url),chrome,crypto,TextEncoder,fetch,AbortSignal,URL,Blob})
const btn=id=>shadow.getElementById(id)
await btn('go').onclick({isTrusted:false});assert.equal(log.length,0)
await btn('go').onclick({isTrusted:true})
assert.equal(log.length,3,btn('status').textContent)
assert.match(btn('status').textContent,/读取完成 · 3 页 · 3 条记录/)
for(const [i,e] of log.entries()){assert.equal(e.url,uri(20*i));if(i)assert.ok(e.clock-log[i-1].clock>=6500)}
assert.equal(active,null)
assert.equal(btn('save').disabled,false)
bad=true;await btn('go').onclick({isTrusted:true})
assert.match(btn('status').textContent,/UID 不匹配/)
assert.equal(active,null)
assert.equal(btn('save').disabled,true)
bad=false
const r=await chrome.runtime.sendMessage({type:'ybtHistory',action:'start',confirmation:'workbench',handle,cursor:0})
await chrome.runtime.sendMessage({type:'ybtHistory',action:'stop',runId:r.runId})
assert.equal(active,null)
assert.equal((await chrome.runtime.sendMessage({type:'ybtHistory',action:'page',runId:r.runId,cursor:20})).ok,false)
console.log('PASS 3 pages, username, interval, test points, UID mismatch, logged out, untrusted click, stop and replay rejection')
const sync=()=>btn('cloud').onclick({isTrusted:true})
const statusText=()=>btn('status').textContent
assert.equal(posted.length,0)
cap=false;await sync();assert.match(statusText(),/未开放/);assert.equal(posted.length,0)
cap=true;drop=true;await sync()
assert.match(statusText(),/response lost/)
await sync()
assert.match(statusText(),/云端已确认 3 条/,statusText())
assert.equal(posted[0].id,posted[1].id)
assert.deepEqual(posted.map(x=>x.cursor),[0,0,20,40])
assert.equal(data.sync['ybt:uid1234'].used,3)
assert.equal(Object.keys(data.records).length,3)
const projected=projectRecords(data,roster.members[0])
assert.equal(projected.records['ybt-42-20200'].result,'AC')
assert.equal(projected.records['ybt-42-20200'].time,'2026-12-15T05:14:15.000Z')
assert.equal(projected.records['ybt-42-20200'].points,undefined)
switched=true;await sync();assert.match(statusText(),/账号或绑定已变更/);assert.equal(posted.length,5);assert.equal(btn('save').disabled,true)
assert.equal(Object.keys(data.records).length,3)
console.log('PASS Worker validation, permission gating, retry with lost receipt, deduplication, cursor, local-only points, account change, record display')
const ts=1760623200
const cf=await fetchCfPractice('sample',0,async u=>{assert.equal(u.searchParams.get('from'),'1');return Response.json({status:'OK',result:[{id:12345,author:{members:[{handle:'sample'}]},problem:{index:'A'},contestId:1234,creationTimeSeconds:ts,programmingLanguage:'C++',verdict:'OK'}]})})
assert.equal(cf.rows[0].task,'CF1234A');assert.equal(cf.rows[0].result,'AC')
const at=await fetchAtResults('sample',{task:'abc123_a',contest:'abc123',since:ts-60},async()=>Response.json(['sample','other'].map((user_id,i)=>({user_id,contest_id:'abc123',problem_id:'abc123_a',id:900+i,epoch_second:ts,language:'C++',result:'WJ'}))),ts+120)
assert.equal(at.rows.length,1);assert.equal(at.rows[0].result,'WAIT')
console.log('PASS Worker Codeforces result, AtCoder pending result and user filtering')
chrome.tabs.query=async()=>[]
const previous=log.length
const start={type:'ybtHistory',action:'start',confirmation:'workbench',handle,cursor:0}
assert.equal((await chrome.runtime.sendMessage(start)).code,'need_username')
assert.equal((await chrome.runtime.sendMessage({...start,username:handle})).code,'filter_mismatch')
assert.equal(log.length,previous)
const byName=await chrome.runtime.sendMessage({...start,username:filter})
assert.equal(byName.ok,true)
assert.equal(log.at(-1).url,uri(0))
await chrome.runtime.sendMessage({type:'ybtHistory',action:'stop',runId:byName.runId})
console.log('PASS no UID as username, explicit username fallback')
