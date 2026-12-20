import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
import {fromOrbit,taskJob,allowedPage,canControlJob,publicJobStatus,loginPage,canResumeJob} from '../extension/protocol.mjs'
import * as protocol from '../extension/protocol.mjs'

const source=readFileSync(new URL('../app/remote.mjs',import.meta.url),'utf8')
const cf={oj:'cf',id:'CF123A',url:'https://codeforces.com/problemset/problem/123/A'}
const at={oj:'at',id:'abc123_a',url:'https://atcoder.jp/contests/abc123/tasks/abc123_a'}
const lg={oj:'lg',id:'P1001',url:'https://www.luogu.com.cn/problem/P1001'}
const ybt={oj:'ybt',id:'YBT1001',url:'https://ybt.ssoier.cn/problem_show.php?pid=1001'}
function client({signedIn=true,caps={cfPracticeImport:true,atResults:true,luoguPracticeImport:true}}={}){
  const store=new Map(), hooks={}, calls=[]
  const ctx=vm.createContext({
    URL,Date,setTimeout,clearTimeout,orbitReadPreview:true,orbitCleanMode:true,orbitV2Reader:{},
    orbitActiveCaps:caps,me:signedIn?{id:'1',links:{cf:'Example',at:'Example',lg:'42'}}:null,
    orbitV2CanSubmit:()=>signedIn,page:'task',active:cf.id,session:1,
    itemOf:id=>[cf,at,lg,ybt].find(x=>x.id===id),
    local:k=>store.get(k),save:(k,v)=>store.set(k,v),$:()=>null,
    h:String,ico:()=>'',btn:(name,label)=>name+':'+label,ext:(url,label)=>label+':'+url,problemSubmitLink:()=>'',toast:x=>calls.push(x),
    document:{addEventListener:(name,fn)=>{hooks[name]=fn},visibilityState:'visible'},
    window:{addEventListener:(name,fn)=>{hooks[name]=fn}},
  })
  vm.runInContext(source,ctx)
  return {ctx,store,hooks,calls}
}
test('original links use canonical judge addresses and reject misleading AtCoder URL',()=>{
  const {ctx}=client()
  assert.equal(ctx.originalTarget(cf),cf.url)
  assert.equal(ctx.originalTarget(at),'https://atcoder.jp/contests/abc123/submit?taskScreenName=abc123_a')
  assert.equal(ctx.originalTarget(lg),lg.url)
  assert.equal(ctx.originalTarget(ybt),ybt.url)
  assert.equal(ctx.originalTarget({...at,url:'https://evil.example/contests/abc123/tasks/abc123_a'}),null)
  assert.equal(ctx.originalTarget({oj:'cf',id:'CF123A/enter'}),null)
})
test('guest never creates a pending sync or starts local helper; bound member stores metadata only',()=>{
  let c=client({signedIn:false})
  c.ctx.rememberOriginalAttempt(cf); c.ctx.rememberOriginalAttempt(at)
  assert.equal(c.store.size,0)
  assert.equal(c.ctx.assistantAvailable(cf),false)
  c=client()
  const since=Math.floor(Date.now()/1000)
  c.ctx.rememberOriginalAttempt(cf,since);c.ctx.rememberOriginalAttempt(at,since)
  assert.equal(c.ctx.activeCfResult().task,cf.id)
  assert.equal(c.ctx.activeAtResult().task,at.id)
  assert.deepEqual(Object.keys(c.ctx.activeCfResult()).sort(),['auto','handle','since','task'])
  assert.equal(c.ctx.assistantAvailable(lg),false)
  c.ctx.me.links.cf='Other'
  assert.equal(c.ctx.activeCfResult(),null)
})
test('CF candidates are real public records matching handle, problem and time, not old AC or file imports',()=>{
  const {ctx}=client(),since=1700000000
  const base={oj:'cf',origin:'query',task:cf.id,handle:'EXAMPLE',time:new Date(since*1000).toISOString(),result:'WA'}
  const rows={good:base,old:{...base,time:new Date((since-1)*1000).toISOString(),result:'AC'},other:{...base,handle:'someone'},wrong:{...base,task:'CF123B'},file:{...base,origin:'file',result:'AC'},waiting:{...base,result:'WAIT',time:new Date((since+1)*1000).toISOString()}}
  assert.deepEqual(Array.from(ctx.matchingCfRecords({records:rows},{task:cf.id,handle:'Example',since}),x=>x.result),['WAIT','WA'])
})
test('extension accepts only explicit workbench origins and no credentials or arbitrary destinations',()=>{
  assert.equal(fromOrbit('https://orbit-oj-auth-lab.pages.dev/app?view=bank'),true)
  assert.equal(fromOrbit('https://orbit-oj.github.io/Website/'),true)
  for(const url of ['https://orbit-oj-auth-lab.pages.dev/app2','https://orbit-oj-auth-lab.pages.dev/api/oj/profile','https://orbit-oj-auth-lab.pages.dev.evil.test/app','https://someone@orbit-oj-auth-lab.pages.dev/app','https://orbit-oj.github.io/other/'])assert.equal(fromOrbit(url),false)
  const input={...cf,handle:'Example',code:'int main(){}'}
  const job=taskJob(input)
  assert.equal(job.destination,'https://codeforces.com/contest/123/submit?submittedProblemIndex=A')
  assert.equal(allowedPage(job,job.destination),true)
  assert.equal(allowedPage(job,'https://codeforces.com/contest/124/submit'),false)
  assert.throws(()=>taskJob({...input,password:'not-a-real-password'}))
  assert.throws(()=>taskJob({...input,oj:'lg'}))
  const atJob=taskJob({...at,handle:'Example',code:'int main(){}'})
  assert.equal(allowedPage(atJob,atJob.destination),true)
  assert.throws(()=>taskJob({...at,url:'https://evil.test/contests/abc123/tasks/abc123_a',handle:'Example',code:'int main(){}'}))
})

const runner=readFileSync(new URL('../extension/runner.js',import.meta.url),'utf8')
async function runAssistant({captcha=false,wrongAccount=false,ambiguous=false,confirmed=true}={}){
  const job={...taskJob({...cf,handle:'Example',code:'int main(){}'}),confirmed}
  const events=[],notices=[]
  const form={method:'post',isConnected:true,noValidate:false,getAttribute:n=>n==='action'?job.destination:null,checkValidity:()=>true,requestSubmit:()=>events.push('submitted')}
  const source={form,name:'source',value:'',dispatchEvent:()=>{}}
  const problem={form,name:'submittedProblemIndex',tagName:'SELECT',options:[{value:'A'}],value:'A',dispatchEvent:()=>{}}
  const language={form,name:'programTypeId',options:[{value:'17',textContent:'GNU G++17'}],value:'17',dispatchEvent:()=>{}}
  const submit={form,type:'submit',getClientRects:()=>[1],getAttribute:()=>null}
  form.elements=[source,problem,language,submit,...(ambiguous?[{...submit}]:[])]
  const header={querySelector:()=>({}),querySelectorAll:()=>[{textContent:wrongAccount?'Other':'Example',href:'https://codeforces.com/profile/'+(wrongAccount?'Other':'Example')}]}
  const document={
    querySelector:s=>s==='#header .lang-chooser'?header:s==='textarea[name="source"]'?source:s==='select[name="programTypeId"]'?language:s==='[name="submittedProblemIndex"]'?problem:s.includes('captcha')&&captcha?{}:null,
    createElement:()=>({style:{}}),body:{append:box=>notices.push(box.textContent)}
  }
  const context=vm.createContext({document,window:{confirm:()=>true},URL,Event:class{},FormData:class{get(n){return n===source.name?source.value:n===problem.name?problem.value:null}},location:{href:job.destination},console,
    chrome:{runtime:{sendMessage:async m=>{events.push(m.type==='progress'?'progress:'+m.phase:m.type);return m.type==='job'?{ok:true,job}:{ok:true}}}}})
  await vm.runInContext(runner,context)
  return {events,notices,source}
}
test('assistant requests a normal original-site submit once only after local confirmation',async()=>{
  const r=await runAssistant()
  assert.deepEqual(r.events,['job','consume','progress:requested','submitted'])
  assert.equal(r.source.value,'int main(){}')
})
test('captcha and ambiguous forms leave the original submit button to the user; wrong account gets no code',async()=>{
  const c=await runAssistant({captcha:true})
  assert.deepEqual(c.events,['job','consume','progress:verification'])
  assert.match(c.notices.at(-1),/原站完成验证码/)
  const a=await runAssistant({ambiguous:true})
  assert.deepEqual(a.events,['job','consume','progress:manual'])
  const b=await runAssistant({wrongAccount:true})
  assert.deepEqual(b.events,['job','progress:login'])
  assert.equal(b.source.value,'')
})

test('assistant progress can be controlled only by the originating trusted top-level Orbit tab',()=>{
  const id='caaf843a-0b92-4b9d-8a7c-11bf0000df88'
  const state={id,sourceTab:42,tab:43,expires:1700000600000,phase:'verification',secret:'must-not-leave-extension'}
  const sender={url:'https://orbit-oj-auth-lab.pages.dev/app',tab:{id:42},frameId:0}
  const now=1700000000000
  assert.equal(canControlJob(state,sender,now),true)
  assert.equal(canControlJob(state,{...sender,tab:{id:43}},now),false)
  assert.equal(canControlJob(state,{...sender,frameId:1},now),false)
  assert.equal(canControlJob(state,{...sender,url:'https://evil.test/app'},now),false)
  assert.equal(canControlJob(state,sender,now+600001),false)
  assert.deepEqual(publicJobStatus(state),{id,phase:'verification',resumeAvailable:false})
})
test('the workbench displays verification status only and ignores another job or a fake verdict',()=>{
  const c=client()
  c.ctx.me.links.cf='Example'
  const v={id:'caaf843a-0b92-4b9d-8a7c-11bf0000df88',phase:'checking',oj:'cf',task:cf.id,handle:'Example',since:Date.now()}
  c.store.set('latest-assistant-job',v)
  assert.equal(c.ctx.applyAssistantStatus('caaf843a-0b92-4b9d-8a7c-11bf0000df89','verification'),false)
  assert.equal(c.ctx.applyAssistantStatus(v.id,'AC'),false)
  assert.equal(c.ctx.applyAssistantStatus(v.id,'verification',true),true)
  const markup=c.ctx.assistantStatusMarkup(cf)
  assert.match(markup,/等待原站验证/)
  assert.match(markup,/打开原站验证/)
  assert.match(markup,/继续原任务/)
  c.ctx.applyAssistantStatus(v.id,'verification',false)
  assert.doesNotMatch(c.ctx.assistantStatusMarkup(cf),/继续原任务/)
  assert.doesNotMatch(markup,/<input|<iframe/)
  assert.equal(c.ctx.assistantStatusMarkup(at),'')
  assert.match(c.ctx.originalResultButtons(lg),/https:\/\/www.luogu.com.cn\/user\/42\/practice/)
  c.ctx.me.links.cf='SomeoneElse'
  assert.equal(c.ctx.activeAssistantJob(),null)
})

test('automatic result lookup waits for the local verification stage to finish',()=>{
  const c=client(),pending={task:cf.id,handle:'Example',since:Math.floor(Date.now()/1000),assistant:true}
  const job={id:'caaf843a-0b92-4b9d-8a7c-11bf0000df88',phase:'verification',oj:'cf',task:cf.id,handle:'Example',since:Date.now()}
  c.store.set('latest-assistant-job',job)
  assert.equal(c.ctx.canAutoSyncAssistant(pending,'cf'),false)
  assert.equal(c.ctx.canAutoSyncAssistant({...pending,assistant:false},'cf'),true)
  assert.equal(c.ctx.canAutoSyncAssistant({...pending,task:'CF123B'},'cf'),true)
  c.store.set('latest-assistant-job',{...job,phase:'requested'})
  assert.equal(c.ctx.canAutoSyncAssistant(pending,'cf'),true)
})

test('without a local trusted confirmation, runner never consumes source or submits',async()=>{
  const r=await runAssistant({confirmed:false})
  assert.deepEqual(r.events,['job','progress:cancelled'])
  assert.equal(r.source.value,'')
})
test('resume is limited to canonical original login/verification tasks, unconsumed and time-bounded',()=>{
  const job=taskJob({...ybt,handle:'Uid123',code:'int main(){}'})
  const now=1700000000000,entry={...job,confirmed:true,state:'ready',expires:now+600000}
  const target={oj:job.oj,origin:job.origin,problem:job.problem}
  const state={target,phase:'login',expires:now+600000}
  assert.equal(loginPage(target,'https://ybt.ssoier.cn/login0.php'),true)
  assert.equal(loginPage(target,'https://evil.test/login0.php'),false)
  assert.equal(loginPage(target,'https://ybt.ssoier.cn/login0.php/other'),false)
  assert.equal(canResumeJob(state,entry,now),true)
  assert.equal(canResumeJob({...state,phase:'requested'},entry,now),false)
  assert.equal(canResumeJob({...state,phase:'manual'},entry,now),false)
  assert.equal(canResumeJob(state,null,now),false)
  assert.equal(canResumeJob(state,{...entry,destination:'https://ybt.ssoier.cn/problem_show.php?pid=123'},now),false)
  assert.equal(canResumeJob({...state,resumeCount:2},entry,now),false)
  assert.equal(canResumeJob({...state,resumedAt:now-2000},entry,now),false)
})
test('isolated bridge permits a queue or resume only after a fresh real confirmation click',async()=>{
  const listeners={},sent=[],answers=[]
  const win={addEventListener:(type,fn)=>{(listeners[type]??=[]).push(fn)},postMessage:msg=>answers.push(msg)}
  const location={origin:'https://orbit-oj-auth-lab.pages.dev',pathname:'/app'}
  const chrome={runtime:{onMessage:{addListener(){}},sendMessage:async msg=>{sent.push(msg);return {ok:true}}}}
  vm.runInContext(readFileSync(new URL('../extension/bridge.js',import.meta.url),'utf8'),vm.createContext({window:win,location,chrome,Date}))
  const request=(type,extra={})=>Promise.all(listeners.message.map(fn=>fn({source:win,origin:location.origin,data:{type,nonce:'a',job:{},...extra}})))
  const click=(trusted,queue)=>listeners.click.forEach(fn=>fn({isTrusted:trusted,target:{closest:selector=>selector.includes('assistant-confirm')?{disabled:false,hasAttribute:()=>queue}:null}}))
  await request('ORBIT_OJ_REQUEST')
  assert.equal(sent.length,0)
  click(false,true);await request('ORBIT_OJ_REQUEST')
  assert.equal(sent.length,0)
  click(true,true);await request('ORBIT_OJ_REQUEST')
  assert.equal(sent[0].confirmation,'workbench')
  await request('ORBIT_OJ_REQUEST')
  assert.equal(sent.length,1)
  await request('ORBIT_OJ_CONTROL',{id:'job',action:'status'})
  assert.equal(sent.length,2)
  await request('ORBIT_OJ_CONTROL',{id:'job',action:'resume'})
  assert.equal(sent.length,2)
  click(true,false);await request('ORBIT_OJ_CONTROL',{id:'job',action:'resume'})
  assert.equal(sent[2].confirmation,'workbench')
  assert.equal(answers.at(-1).answer.ok,true)
  await request('ORBIT_OJ_YBT_RESULTS',{handle:'Uid123'})
  click(true,true);await request('ORBIT_OJ_YBT_RESULTS',{handle:'Uid123'})
  assert.equal(sent.length,3,'submit confirmation never grants history access')
  listeners.click.forEach(fn=>fn({isTrusted:true,target:{closest:selector=>selector.includes('ybt-results')?{disabled:false}:null}}))
  await request('ORBIT_OJ_YBT_RESULTS',{handle:'Uid123'})
  assert.deepEqual([sent.length,sent[3].type], [4,'readVisibleYbt'])
  await request('ORBIT_OJ_YBT_RESULTS',{handle:'Uid123'})
  assert.equal(sent.length,4,'a history click grants at most one read')
})

test('background worker keeps the Orbit tab active and restores a pending login task only once allowed',async()=>{
  const storage=new Map(),actions=[],notifications=[]
  let listener
  const chrome={
    runtime:{onMessage:{addListener:fn=>{listener=fn}}},
    storage:{session:{get:async key=>({[key]:storage.get(key)}),set:async obj=>{for(const [k,v] of Object.entries(obj))storage.set(k,v)},remove:async keys=>{for(const k of Array.isArray(keys)?keys:[keys])storage.delete(k)}}},
    tabs:{create:async options=>{actions.push(['create',options]);return {id:77,windowId:7}},update:async (id,options)=>{actions.push(['update',id,options]);return {id,windowId:7}},get:async id=>({id,windowId:7}),sendMessage:async (id,m)=>notifications.push([id,m]),onUpdated:{addListener(){}},onRemoved:{addListener(){}}},
    windows:{update:async (id,o)=>actions.push(['window',id,o])}
  }
  const id='caaf843a-0b92-4b9d-8a7c-11bf0000df88'
  const source={url:'https://orbit-oj-auth-lab.pages.dev/app',tab:{id:42,windowId:7},frameId:0}
  const runnerSender={url:ybt.url,tab:{id:77},frameId:0}
  const context=vm.createContext({...protocol,chrome,Date,URL,crypto:{randomUUID:()=>id},console})
  vm.runInContext(readFileSync(new URL('../extension/background.js',import.meta.url),'utf8').replace(/^import .*\n/gm,''),context)
  const send=(m,s=source)=>new Promise(resolve=>listener(m,s,resolve))
  const input={...ybt,handle:'Uid123',code:'int main(){}'}
  const denied=await send({type:'queue',job:input})
  assert.equal(denied.ok,false)
  assert.equal(actions.length,0)
  const queued=await send({type:'queue',job:input,confirmation:'workbench'})
  assert.equal(queued.ok,true)
  assert.equal(queued.jobId,id)
  assert.equal(actions[0][0],'create')
  assert.equal(actions[0][1].active,false)
  assert.equal(actions.some(x=>x[0]==='window'),false)
  assert.equal((await send({type:'progress',phase:'login'},runnerSender)).ok,true)
  assert.equal(notifications.at(-1)[1].status.resumeAvailable,true)
  assert.equal(Object.hasOwn(notifications.at(-1)[1].status,'code'),false)
  assert.equal((await send({type:'control',id,action:'resume'})).ok,false)
  assert.equal((await send({type:'control',id,action:'resume',confirmation:'workbench'},{...source,tab:{id:43,windowId:7}})).ok,false)
  assert.equal((await send({type:'control',id,action:'resume',confirmation:'workbench'})).ok,true)
  assert.equal(actions.at(-1)[2].url,ybt.url)
  assert.equal((await send({type:'consume'},runnerSender)).ok,true)
  assert.equal((await send({type:'progress',phase:'verification'},runnerSender)).ok,true)
  assert.equal(notifications.at(-1)[1].status.resumeAvailable,false)
  assert.equal((await send({type:'control',id,action:'resume',confirmation:'workbench'})).ok,false)
})
test('YBT remains a manual original-site submission even if the verified form is ready',async()=>{
  const job={...taskJob({...ybt,handle:'Uid123',code:'int main(){}'}),confirmed:true}
  const events=[]
  const form={method:'post',isConnected:true,getAttribute:n=>n==='action'?job.destination:null,checkValidity:()=>true,requestSubmit:()=>events.push('submitted')}
  const source={form,name:'source',value:'',dispatchEvent(){}}
  const problem={form,name:'pid',tagName:'INPUT',value:'1001'}
  const language={form,name:'language',value:'17',options:[{value:'17',textContent:'C++17'}],dispatchEvent(){}}
  const header={querySelectorAll:()=>[{href:'https://ybt.ssoier.cn/userinfo.php?name=Uid123'}]}
  const document={querySelector:s=>s==='header'?header:s==='textarea[name="source"],textarea[name="code"]'?source:s==='select[name="language"]'?language:s==='input[name="pid"],input[name="problem_id"]'?problem:null,createElement:()=>({style:{}}),body:{append(){}}}
  const chrome={runtime:{sendMessage:async m=>{events.push(m.type==='progress'?m.phase:m.type);return m.type==='job'?{ok:true,job}:{ok:true}}}}
  await vm.runInContext(runner,vm.createContext({document,chrome,URL,Event:class{},FormData:class{get(k){return k===source.name?source.value:problem.value}},location:{href:job.destination},console}))
  assert.deepEqual(events,['job','consume','manual'])
  assert.equal(source.value,'int main(){}')
})
