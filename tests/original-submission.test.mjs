import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
import {fromOrbit,taskJob,allowedPage,canControlJob,publicJobStatus} from '../extension/protocol.mjs'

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
async function runAssistant({captcha=false,wrongAccount=false,ambiguous=false}={}){
  const job=taskJob({...cf,handle:'Example',code:'int main(){}'})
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
  assert.deepEqual(r.events,['job','progress:confirm','consume','progress:requested','submitted'])
  assert.equal(r.source.value,'int main(){}')
})
test('captcha and ambiguous forms leave the original submit button to the user; wrong account gets no code',async()=>{
  const c=await runAssistant({captcha:true})
  assert.deepEqual(c.events,['job','progress:confirm','consume','progress:verification'])
  assert.match(c.notices.at(-1),/原站完成验证码/)
  const a=await runAssistant({ambiguous:true})
  assert.deepEqual(a.events,['job','progress:confirm','consume','progress:manual'])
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
  assert.deepEqual(publicJobStatus(state),{id,phase:'verification'})
})
test('the workbench displays verification status only and ignores another job or a fake verdict',()=>{
  const c=client()
  c.ctx.me.links.cf='Example'
  const v={id:'caaf843a-0b92-4b9d-8a7c-11bf0000df88',phase:'checking',oj:'cf',task:cf.id,handle:'Example',since:Date.now()}
  c.store.set('latest-assistant-job',v)
  assert.equal(c.ctx.applyAssistantStatus('caaf843a-0b92-4b9d-8a7c-11bf0000df89','verification'),false)
  assert.equal(c.ctx.applyAssistantStatus(v.id,'AC'),false)
  assert.equal(c.ctx.applyAssistantStatus(v.id,'verification'),true)
  const markup=c.ctx.assistantStatusMarkup(cf)
  assert.match(markup,/等待原站验证/)
  assert.match(markup,/打开原站验证窗口/)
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
