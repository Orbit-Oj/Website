import {taskJob,fromOrbit,allowedPage,runnerPhases,validJobId,canControlJob,publicJobStatus} from './protocol.mjs'
let queueBusy=false
const rateKey='last-practice-job'
const consuming=new Set()
const key=id=>'job:'+id
const pointer=id=>'tab-job:'+id
const statusKey=id=>'job-status:'+id
const ttl=10*60*1000
const get=async k=>(await chrome.storage.session.get(k))[k]
async function stateForTab(tab){
  const id=await get(pointer(tab))
  if(!validJobId(id))return null
  const state=await get(statusKey(id))
  if(!state||state.expires<Date.now()){
    await chrome.storage.session.remove([key(tab),pointer(tab),statusKey(id)])
    return null
  }
  return state
}
async function publish(state,phase){
  // Restrict events to a small, non-sensitive enum and the original requesting tab.
  const next={...state,phase}
  await chrome.storage.session.set({[statusKey(state.id)]:next})
  try{await chrome.tabs.sendMessage(state.sourceTab,{type:'orbitJobStatus',status:publicJobStatus(next)},{frameId:0})}catch{}
  return next
}
async function openOriginal(){
  // A small independent browser window keeps the Orbit workbench open behind it.
  // This remains the real judge origin and its ordinary browser security context.
  const popup=await chrome.windows.create({url:'about:blank',type:'popup',width:980,height:760,focused:true})
  const [tab]=popup?.tabs?.length?popup.tabs:await chrome.tabs.query({windowId:popup.id})
  if(!Number.isInteger(tab?.id))throw Error('未能创建原站窗口')
  return tab
}
chrome.runtime.onMessage.addListener((message,sender,reply)=>{
  ;(async()=>{
    if(!message||typeof message!=='object')return {ok:false}
    if(message.type==='queue'){
      if(!fromOrbit(sender.url)||!sender.tab||sender.frameId!==0)throw Error('来源不受信任')
      if(queueBusy)throw Error('已有请求正在检查，请勿重复提交')
      queueBusy=true
      try{
        const last=await get(rateKey)||0
        if(Date.now()-last<40000)throw Error('请间隔至少 40 秒再提交')
        const job=taskJob(message.job)
        // No practice submission can be sent in a live Codeforces contest.
        if(job.oj==='cf'){
          const res=await fetch('https://codeforces.com/api/contest.standings?contestId='+job.contest+'&from=1&count=1',{redirect:'error',signal:AbortSignal.timeout(15000)})
          const data=await res.json()
          if(!res.ok||data.status!=='OK'||data.result?.contest?.phase!=='FINISHED')throw Error('无法确认 CF 比赛已结束，请在原站操作')
        }
        await chrome.storage.session.set({[rateKey]:Date.now()})
        const tab=await openOriginal()
        const id=crypto.randomUUID(),expires=Date.now()+ttl
        const state={id,sourceTab:sender.tab.id,tab:tab.id,expires,phase:'checking',target:{oj:job.oj,origin:job.origin,contest:job.contest,problem:job.problem}}
        await chrome.storage.session.set({[key(tab.id)]:{...job,expires,state:'ready'},[pointer(tab.id)]:id,[statusKey(id)]:state})
        await chrome.tabs.update(tab.id,{url:job.destination})
        return {ok:true,jobId:id,phase:'checking',message:'已打开独立原站窗口，Orbit 提交页会保留进度。'}
      }finally{queueBusy=false}
    }
    if(message.type==='control'){
      if(!validJobId(message.id)||!['focus','status'].includes(message.action))return {ok:false}
      const state=await get(statusKey(message.id))
      if(!canControlJob(state,sender))return {ok:false,message:'本机请求已失效，请检查原站记录。'}
      if(message.action==='focus'){
        if(state.phase==='closed')return {ok:false,message:'原站窗口已关闭，请先核对是否曾提交。'}
        const tab=await chrome.tabs.get(state.tab)
        await chrome.tabs.update(tab.id,{active:true})
        await chrome.windows.update(tab.windowId,{focused:true})
      }
      return {ok:true,...publicJobStatus(state)}
    }
    if(!sender.tab||sender.frameId!==0)throw Error('页面无效')
    const k=key(sender.tab.id)
    if(message.type==='progress'){
      const state=await stateForTab(sender.tab.id)
      if(!state||!allowedPage(state.target,sender.url)||!runnerPhases.includes(message.phase))return {ok:false}
      if(['closed','cancelled','returned'].includes(state.phase))return {ok:false}
      await publish(state,message.phase)
      if(message.phase==='cancelled')await chrome.storage.session.remove(k)
      return {ok:true}
    }
    const entry=await get(k)
    if(entry&&entry.expires<Date.now()){await chrome.storage.session.remove(k);return {ok:false}}
    if(!entry||entry.state==='sent'||!allowedPage(entry,sender.url))return {ok:false}
    if(message.type==='job')return {ok:true,job:entry}
    if(message.type==='consume'){
      if(entry.state!=='ready'||consuming.has(k))throw Error('请求已使用')
      consuming.add(k)
      try{
        const current=await get(k)
        if(!current||current.state!=='ready'||current.expires<Date.now())return {ok:false}
        // Remove code before sending. Never automatically repeat an ambiguous submit.
        await chrome.storage.session.remove(k)
        return {ok:true}
      }finally{consuming.delete(k)}
    }
    return {ok:false}
  })().then(reply,e=>reply({ok:false,message:e.message}));return true
})
chrome.tabs.onUpdated.addListener((tab,change)=>{
  if(!change.url)return
  void (async()=>{
    const state=await stateForTab(tab)
    if(!state||['closed','cancelled'].includes(state.phase))return
    let u;try{u=new URL(change.url)}catch{return}
    if(allowedPage(state.target,u.href))return
    if(u.origin===state.target.origin&&/^(?:\/login|\/enter)(?:\/|$)/.test(u.pathname)){
      await publish(state,'login');return
    }
    // Navigation does not prove that a submission occurred. The public
    // provider records (if available) are the only source of a verdict.
    if(['requested','manual','verification'].includes(state.phase))await publish(state,'returned')
    else await publish(state,'manual')
  })().catch(()=>{})
})
chrome.tabs.onRemoved.addListener(tab=>{
  void (async()=>{
    const state=await stateForTab(tab)
    if(state)await publish(state,'closed')
    await chrome.storage.session.remove([key(tab),pointer(tab)])
  })().catch(()=>{})
})
