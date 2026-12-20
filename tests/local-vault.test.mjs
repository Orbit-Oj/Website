import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {createVault,unlockVault,sealVault,loginProvider,validateCredential,VAULT_ITERATIONS} from '../extension/vault-crypto.mjs'
import {createVaultService,VAULT_STORAGE_KEY} from '../extension/vault-service.mjs'
import {fillNativeLogin} from '../extension/vault-fill.mjs'

const passphrase='fictional independent passphrase 41'
const entry={provider:'cf',username:'mock-only-handle',password:'fictional-OJ-secret-32'}
const ybt={provider:'ybt',username:'test-ybt',password:'test-ybt-only'}
test('vault uses authenticated encryption, unique IVs, and rejects wrong or modified ciphertext',async()=>{
  const {key,salt,record}=await createVault(passphrase)
  assert.equal(key.extractable,false)
  assert.equal(record.iterations,VAULT_ITERATIONS)
  const first=await sealVault(key,salt,[entry]),second=await sealVault(key,salt,[entry])
  assert.notEqual(first.iv,second.iv)
  assert.notEqual(first.ciphertext,second.ciphertext)
  for(const secret of [passphrase,entry.username,entry.password])assert.equal(JSON.stringify(first).includes(secret),false)
  assert.deepEqual((await unlockVault(first,passphrase)).entries,[entry])
  await assert.rejects(unlockVault(first,'incorrect passphrase 123'))
  const altered={...first,ciphertext:(first.ciphertext[0]==='A'?'B':'A')+first.ciphertext.slice(1)}
  await assert.rejects(unlockVault(altered,passphrase))
  await assert.rejects(unlockVault({...first,iterations:1},passphrase))
  await assert.rejects(sealVault(key,salt,[entry,entry]))
})
test('login origin and path are exact and unsupported entries are refused',()=>{
  const cases={
    'https://codeforces.com/enter':'cf','https://atcoder.jp/login?continue=%2F':'at',
    'https://ybt.ssoier.cn/login0.php':'ybt','http://codeforces.com/enter':null,
    'https://codeforces.com.evil.test/enter':null,'https://codeforces.com@evil.test/enter':null,
    'https://evil.test@codeforces.com/enter':null,'https://codeforces.com:444/enter':null,
    'https://codeforces.com/enter/fake':null,'https://ybt.ssoier.cn/':null,
    'https://www.luogu.com.cn/auth/login':null,'https://orbit-oj-auth-lab.pages.dev/app':null
  }
  for(const [url,want] of Object.entries(cases))assert.equal(loginProvider(url),want,url)
  assert.throws(()=>validateCredential({...entry,provider:'__proto__'}))
  assert.throws(()=>validateCredential({...entry,extra:'test'}))
  assert.throws(()=>validateCredential({...entry,password:'a\nb'}))
})
function fakeBrowser(){
  const data=new Map(),calls=[]
  let tab={id:1,url:'https://codeforces.com/enter'}
  const api={
    runtime:{id:'orbit-test',getURL:path=>'chrome-extension://orbit-test/'+path},
    storage:{local:{
      setAccessLevel:async o=>calls.push(['access',o]),
      get:async k=>({[k]:data.get(k)}),
      set:async o=>{for(const [k,v] of Object.entries(o))data.set(k,structuredClone(v))},
      remove:async k=>data.delete(k)
    }},
    tabs:{query:async o=>{calls.push(['query',o]);return [tab]}},
    scripting:{executeScript:async o=>{calls.push(['fill',o]);return [{frameId:0,result:{ok:true,message:'page-derived detail'}}]}}
  }
  const popup={id:'orbit-test',url:api.runtime.getURL('popup.html')}
  return {api,data,calls,popup,setTab:url=>{tab={id:1,url}}}
}
test('vault API rejects original/Orbit web callers and never returns plaintext',async()=>{
  const f=fakeBrowser(),v=createVaultService(f.api)
  const send=(action,params={},sender=f.popup)=>v({type:'vault',action,...params},sender)
  for(const url of ['https://orbit-oj-auth-lab.pages.dev/app','https://codeforces.com/enter','chrome-extension://orbit-test/other.html']){
    assert.equal((await send('create',{passphrase},{id:'orbit-test',url,tab:{id:3}})).ok,false)
  }
  assert.equal((await send('status',{}, {...f.popup,tab:{id:1}})).ok,false)
  assert.equal(f.calls.length,0)
  assert.equal((await send('create',{passphrase})).ok,true)
  assert.deepEqual(f.calls[0],['access',{accessLevel:'TRUSTED_CONTEXTS'}])
  const saved=await send('save',{entry})
  assert.deepEqual(saved.entries,[{provider:'cf',username:entry.username}])
  await send('save',{entry:ybt})
  for(const secret of [entry.username,entry.password,ybt.username,ybt.password,passphrase])assert.equal(JSON.stringify([...f.data]).includes(secret),false)
  assert.equal(f.data.size,1)
  assert.equal((await send('fill',{provider:'cf',tabId:5})).ok,false)
  f.setTab('https://orbit-oj-auth-lab.pages.dev/app')
  assert.equal((await send('fill',{provider:'cf'})).ok,false)
  f.setTab('https://atcoder.jp/login')
  assert.equal((await send('fill',{provider:'cf'})).ok,false)
  assert.equal(f.calls.filter(x=>x[0]==='fill').length,0)
  f.setTab('https://codeforces.com/enter')
  const filled=await send('fill',{provider:'cf'})
  assert.equal(filled.ok,true)
  assert.equal(JSON.stringify(filled).includes(entry.password),false)
  assert.equal(JSON.stringify(filled).includes('page-derived detail'),false)
  const injection=f.calls.find(x=>x[0]==='fill')[1]
  assert.deepEqual(injection.target,{tabId:1,frameIds:[0]})
  assert.equal(injection.world,'ISOLATED')
  assert.equal(injection.func,fillNativeLogin)
  assert.deepEqual(injection.args,[{provider:'cf',origin:'https://codeforces.com',login:'/enter'},{username:entry.username,password:entry.password}])
  assert.equal((await send('delete',{provider:'cf'})).entries.length,1)
  assert.deepEqual((await unlockVault(f.data.get(VAULT_STORAGE_KEY),passphrase)).entries,[ybt])
  assert.equal((await send('lock')).unlocked,false)
  assert.equal((await send('fill',{provider:'ybt'})).ok,false)
  assert.deepEqual((await send('status')).entries,[])
  const restarted=createVaultService(f.api)
  const restored=await restarted({type:'vault',action:'status'},f.popup)
  assert.equal(restored.exists,true)
  assert.equal(restored.unlocked,false)
  assert.equal((await send('reset',{confirmation:'no'})).ok,false)
  assert.equal(f.data.size,1)
  assert.equal((await send('reset',{confirmation:'erase-local-vault'})).exists,false)
  assert.equal(f.data.size,0)
})
test('idle expiry, wrong passphrase and unsupported trusted storage fail safely',async()=>{
  const f=fakeBrowser()
  let time=1000
  const v=createVaultService(f.api,{now:()=>time,idleMs:300000})
  const send=(action,params={})=>v({type:'vault',action,...params},f.popup)
  await send('create',{passphrase})
  await send('save',{entry})
  time+=301000
  assert.equal((await send('fill',{provider:'cf'})).ok,false)
  assert.equal((await send('status')).unlocked,false)
  assert.equal((await send('unlock',{passphrase:'fictional wrong phrase'})).ok,false)
  assert.equal((await send('unlock',{passphrase})).ok,false)
  time+=2100
  assert.equal((await send('unlock',{passphrase})).unlocked,true)
  await send('lock')
  delete f.api.storage.local.setAccessLevel
  assert.equal((await send('unlock',{passphrase})).ok,false)
  assert.equal(f.data.size,1)
})

function runFill(options={}){
  const url=options.url||'https://codeforces.com/enter'
  const location=new URL(url)
  const events=[]
  class Input{
    constructor(type,name){this.type=type;this.name=name;this.autocomplete='';this._value=''}
    get value(){return this._value}
    set value(v){this._value=v}
    getClientRects(){return [1]}
    dispatchEvent(event){events.push([this.name,event.type]);if(this===account&&options.onAccountInput)options.onAccountInput(form)}
  }
  const account=new Input('text','handleOrEmail'),password=new Input('password','password')
  const form={isConnected:true,method:options.method||'post',target:'',
    elements:[account,password],action:options.action||'/enter',
    getAttribute(name){return name==='action'?this.action:null},
    requestSubmit(){events.push('submit')},submit(){events.push('submit')}
  }
  if(options.extraPassword)form.elements.push(new Input('password','extra'))
  if(options.existing)password.value='already present'
  password.form=form;account.form=form
  const window={};window.top=options.frame?{}:window
  const document={visibilityState:options.hidden?'hidden':'visible',querySelectorAll:()=>form.elements.filter(x=>x.type==='password')}
  const context=vm.createContext({URL,location,window,document,HTMLInputElement:Input,
    getComputedStyle:()=>({display:'block',visibility:'visible'}),Event:class{constructor(type){this.type=type}}})
  const call=vm.runInContext('('+fillNativeLogin.toString()+')',context)
  const result=call({provider:'cf',origin:'https://codeforces.com',login:'/enter'},entry)
  return {result,account,password,events}
}
test('isolated native form helper fills only verified original login and never submits',()=>{
  const good=runFill()
  assert.equal(good.result.ok,true)
  assert.equal(good.account.value,entry.username)
  assert.equal(good.password.value,entry.password)
  assert.equal(good.events.includes('submit'),false)
  for(const options of [
    {url:'https://spoof.test/enter'},{url:'https://codeforces.com/problemset'},
    {method:'get'},{action:'https://spoof.test/enter'},{action:'/different'},
    {extraPassword:true},{frame:true},{hidden:true},{existing:true},
    {onAccountInput:form=>{form.action='https://spoof.test/enter'}},
    {onAccountInput:form=>{form.method='get'}},
    {onAccountInput:form=>{form.target='_blank'}}
  ]){
    const result=runFill(options)
    assert.equal(result.result.ok,false,JSON.stringify(options))
    assert.notEqual(result.password.value,entry.password)
    assert.equal(result.events.includes('submit'),false)
  }
})
