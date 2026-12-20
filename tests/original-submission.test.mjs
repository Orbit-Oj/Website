import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
import {fromOrbit,taskJob,allowedPage} from '../extension/protocol.mjs'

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
    local:k=>store.get(k),save:(k,v)=>store.set(k,v),
    h:String,ico:()=>'',btn:(name,label)=>name+':'+label,problemSubmitLink:()=>'',toast:x=>calls.push(x),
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
