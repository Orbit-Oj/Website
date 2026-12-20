import {PROVIDERS,isProvider,loginProvider,validateCredential,createVault,unlockVault,sealVault} from './vault-crypto.mjs'
import {fillNativeLogin} from './vault-fill.mjs'

export const VAULT_STORAGE_KEY='orbit-local-vault-v1'
const fields={
  status:[],create:['passphrase'],unlock:['passphrase'],lock:[],
  save:['entry'],delete:['provider'],reset:['confirmation'],fill:['provider']
}
const failure=message=>({ok:false,message})
// Only the installed extension's own popup can operate the vault. Neither Orbit
// web content nor a content script on any original OJ can invoke these actions.
export function createVaultService(api,{now=Date.now,idleMs=300000}={}){
  let state=null,timer=null,deadline=0,retryAt=0,tail=Promise.resolve()
  function lock(){
    if(timer!==null)clearTimeout(timer)
    timer=null;deadline=0;state=null
  }
  function touch(){
    if(timer!==null)clearTimeout(timer)
    deadline=now()+idleMs
    timer=setTimeout(lock,idleMs)
    timer?.unref?.()
  }
  function active(){if(state&&now()>=deadline)lock();return state}
  function trusted(sender){
    return sender?.id===api.runtime.id&&!sender.tab&&sender.url===api.runtime.getURL('popup.html')
  }
  function valid(request){
    if(!request||request.type!=='vault'||!Object.hasOwn(fields,request.action))return false
    const expected=['type','action',...fields[request.action]]
    return Object.keys(request).length===expected.length&&expected.every(k=>Object.hasOwn(request,k))
  }
  async function process(request){
    // Chrome storage.local is otherwise available to extension content scripts.
    // Fail closed on unsupported browsers; do not fall back to exposed storage.
    const local=api.storage.local
    await local.setAccessLevel({accessLevel:'TRUSTED_CONTEXTS'})
    const data=(await local.get(VAULT_STORAGE_KEY))[VAULT_STORAGE_KEY]
    const exists=data!==undefined
    if(!exists)lock()
    const current=active()
    const status=()=>({ok:true,exists,unlocked:!!active(),entries:active()?.entries.map(({provider,username})=>({provider,username}))??[]})
    switch(request.action){
      case 'status':return status()
      case 'lock':lock();return status()
      case 'create':{
        if(exists)return failure('本机已有保险库，请解锁或明确删除')
        const created=await createVault(request.passphrase)
        await local.set({[VAULT_STORAGE_KEY]:created.record})
        state={key:created.key,salt:created.salt,entries:created.entries};touch()
        return {ok:true,exists:true,unlocked:true,entries:[]}
      }
      case 'unlock':{
        if(!exists)return failure('请先创建本机保险库')
        if(now()<retryAt)return failure('请稍等几秒后再试')
        lock()
        try{state=await unlockVault(data,request.passphrase);retryAt=0;touch();return status()}
        catch{retryAt=now()+2000;return failure('解锁失败：口令错误或数据损坏')}
      }
      case 'reset':{
        if(request.confirmation!=='erase-local-vault')return failure('需要本人确认永久删除')
        lock();await local.remove(VAULT_STORAGE_KEY)
        return {ok:true,exists:false,unlocked:false,entries:[]}
      }
    }
    if(!current)return failure('保险库已锁定，请先解锁')
    if(request.action==='save'||request.action==='delete'){
      let next
      if(request.action==='save'){
        const entry=validateCredential(request.entry)
        next=[...current.entries.filter(x=>x.provider!==entry.provider),entry]
      }else{
        if(!isProvider(request.provider))return failure('不支持的平台')
        next=current.entries.filter(x=>x.provider!==request.provider)
      }
      const record=await sealVault(current.key,current.salt,next)
      if(active()!==current)return failure('保险库已锁定，请重新解锁后操作')
      await local.set({[VAULT_STORAGE_KEY]:record})
      if(active()===current){current.entries=next;touch()}
      return status()
    }
    if(request.action==='fill'){
      if(!isProvider(request.provider))return failure('不支持的平台')
      const entry=current.entries.find(x=>x.provider===request.provider)
      if(!entry)return failure('没有此原站的本机凭据')
      const tabs=await api.tabs.query({active:true,currentWindow:true})
      const tab=tabs[0]
      if(tabs.length!==1||!Number.isInteger(tab?.id)||loginProvider(tab.url)!==entry.provider)
        return failure('请先在当前标签页打开相应的真实原站登录页')
      if(active()!==current)return failure('保险库已锁定，请重新解锁')
      const p=PROVIDERS[entry.provider]
      const results=await api.scripting.executeScript({
        target:{tabId:tab.id,frameIds:[0]},world:'ISOLATED',func:fillNativeLogin,
        args:[{provider:entry.provider,origin:p.origin,login:p.login},{username:entry.username,password:entry.password}]
      })
      if(active()===current)touch()
      // Do not relay any page-derived detail; only return the fixed outcome.
      if(results?.length===1&&results[0].frameId===0&&results[0].result?.ok===true)
        return {ok:true,message:'已填充原站登录表单，请核对并在原站登录。'}
      return failure('无法核对或填充当前原站表单，请在原站手动登录')
    }
    return failure('不支持的保险库操作')
  }
  return (request,sender)=>{
    if(!trusted(sender)||!valid(request))return Promise.resolve(failure('仅本机扩展弹窗可以操作保险库'))
    const work=tail.then(()=>process(request)).catch(()=>failure('保险库操作失败，请检查浏览器支持及输入后重试'))
    tail=work.then(()=>{})
    return work
  }
}
let service
export function handleVaultMessage(message,sender){
  service??=createVaultService(chrome)
  return service(message,sender)
}
