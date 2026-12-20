import {taskJob,fromOrbit,allowedPage,runnerPhases,validJobId,canControlJob,publicJobStatus,loginPage,canResumeJob} from './protocol.mjs'
import {handleVaultMessage} from './vault-service.mjs'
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
  next.resumeAvailable=canResumeJob(next,await get(key(state.tab)))
  await chrome.storage.session.set({[statusKey(state.id)]:next})
  try{await chrome.tabs.sendMessage(state.sourceTab,{type:'orbitJobStatus',status:publicJobStatus(next)},{frameId:0})}catch{}
  return next
}
async function openOriginal(source){
  // Do not switch focus on an ordinary submission. The real original site is
  // loaded in the user's own browser profile, never a server-side browser.
  const tab=await chrome.tabs.create({url:'about:blank',active:false,windowId:source.windowId})
  if(!Number.isInteger(tab?.id))throw Error('未能创建原站后台标签页')
  return tab
}
const ybtSessionKey='ybt-history-session'
const ybtLastKey='ybt-history-last'
let ybtBusy=false
const ybtValidCursor=n=>Number.isSafeInteger(n)&&n>=0&&n<=19980&&n%20===0
const ybtUid=h=>typeof h==='string'&&/^Uid[1-9]\d{0,14}$/.test(h)
const ybtFilter=h=>typeof h==='string'&&/^[A-Za-z0-9_][A-Za-z0-9_.-]{0,31}$/.test(h)
const ybtDelay=ms=>new Promise(resolve=>setTimeout(resolve,ms))
const ybtStatus=(filter,cursor)=>'https://ybt.ssoier.cn/status.php?'+new URLSearchParams({start:String(cursor),showname:filter,showpid:'',showres:'',showlang:''})
async function clearYbt(state){
  await chrome.storage.session.remove(ybtSessionKey)
  if(!state||!Number.isInteger(state.tab))return
  try{
    const tab=await chrome.tabs.get(state.tab)
    // Only close a background tab created for this scan. If the person opened it,
    // don't take their current browsing page away.
    if(!tab.active&&((tab.url==='about:blank')||new URL(tab.url||tab.pendingUrl).origin==='https://ybt.ssoier.cn'))await chrome.tabs.remove(state.tab)
  }catch{}
}
async function ybtRead(state,cursor,filter,resolveAlias=false){
  const last=await get(ybtLastKey)||0
  if(Date.now()-last<6500)await ybtDelay(6500-(Date.now()-last))
  const now=Date.now(),url=ybtStatus(filter,cursor)
  if(now>state.expires)return {ok:false,code:'expired'}
  await chrome.storage.session.set({[ybtLastKey]:now})
  await chrome.tabs.update(state.tab,{url})
  const until=Date.now()+14000
  while(Date.now()<until){
    const tab=await chrome.tabs.get(state.tab)
    if(tab.status==='complete'&&!tab.pendingUrl&&tab.url){
      if(tab.url!==url){
        if(new URL(tab.url).origin==='https://ybt.ssoier.cn'&&new URL(tab.url).pathname==='/login0.php')return {ok:false,code:'login_required'}
        if(!tab.url.startsWith('about:')&&new URL(tab.url).origin!=='https://ybt.ssoier.cn')return {ok:false,code:'page_changed'}
      }else{
        try{
          const data=await chrome.tabs.sendMessage(state.tab,{type:'ybtSessionPage',handle:state.handle,filter,cursor,resolveAlias},{frameId:0})
          if(data?.ok===true&&Array.isArray(data.rows)&&data.rows.length<=20&&
            (data.next===null||data.next===cursor+20)&&data.rows.every(r=>r?.uid===state.handle))return data
          return {ok:false,code:['login_required','filter_mismatch','page_changed','use_username'].includes(data?.code)?data.code:'page_changed',
            ...(['filter_mismatch','use_username'].includes(data?.code)&&ybtFilter(data.filter)?{filter:data.filter}:{})}
        }catch{/* Wait for the content script to attach, without re-requesting the page. */}
      }
    }
    await ybtDelay(250)
  }
  return {ok:false,code:'page_changed'}
}
async function ybtHistory(message,sender){
  if(!fromOrbit(sender.url)||!sender.tab||sender.frameId!==0)return {ok:false,code:'denied'}
  if(ybtBusy)return {ok:false,code:'busy'}
  ybtBusy=true
  let state
  try{
    state=await get(ybtSessionKey)
    if(message.action==='stop'){
      if(state?.sourceTab===sender.tab.id&&state.id===message.runId)await clearYbt(state)
      return {ok:true}
    }
    if(message.action==='start'){
      if(message.confirmation!=='workbench'||!ybtUid(message.handle)||!ybtValidCursor(message.cursor))return {ok:false,code:'denied'}
      if(state&&state.expires>Date.now()&&state.sourceTab!==sender.tab.id)return {ok:false,code:'busy'}
      if(state)await clearYbt(state)
      const tab=await openOriginal(sender.tab)
      state={id:crypto.randomUUID(),sourceTab:sender.tab.id,tab:tab.id,handle:message.handle,filter:message.handle,next:message.cursor,expires:Date.now()+20*60*1000}
      await chrome.storage.session.set({[ybtSessionKey]:state})
    }else if(message.action!=='page'||!state||state.sourceTab!==sender.tab.id||state.id!==message.runId||!ybtValidCursor(message.cursor)||state.next!==message.cursor||state.expires<Date.now()){
      return {ok:false,code:'expired'}
    }
    let answer=await ybtRead(state,message.cursor,state.filter,message.action==='start')
    if(message.action==='start'&&['filter_mismatch','use_username'].includes(answer.code)&&ybtFilter(answer.filter)&&answer.filter!==state.filter){
      // A nickname read from the verified logged-in user's menu is the only
      // permitted alternative; never guess one or try a global records scan.
      state.filter=answer.filter
      answer=await ybtRead(state,message.cursor,state.filter)
    }
    if(!answer.ok){await clearYbt(state);return {ok:false,code:answer.code}}
    const result={ok:true,runId:state.id,rows:answer.rows,next:answer.next}
    if(answer.next===null)await clearYbt(state)
    else await chrome.storage.session.set({[ybtSessionKey]:{...state,next:answer.next}})
    return result
  }catch{if(state)await clearYbt(state);return {ok:false,code:'page_changed'}}
  finally{ybtBusy=false}
}
chrome.runtime.onMessage.addListener((message,sender,reply)=>{
  ;(async()=>{
    if(!message||typeof message!=='object')return {ok:false}
    if(message.type==='vault')return handleVaultMessage(message,sender)
    if(message.type==='ybtHistory')return ybtHistory(message,sender)
    if(message.type==='readVisibleYbt'){
      if(!fromOrbit(sender.url)||!sender.tab||sender.frameId!==0||message.confirmation!=='workbench')throw Error('请在 Orbit 本人点击同步')
      const handle=message.handle
      if(typeof handle!=='string'||!/^Uid[1-9]\d{0,14}$/.test(handle))throw Error('一本通绑定 UID 无效')
      const tabs=await chrome.tabs.query({windowId:sender.tab.windowId,url:'https://ybt.ssoier.cn/status.php*'})
      const matches=tabs.filter(tab=>{
        if(!tab.url||tab.pendingUrl||tab.status!=='complete')return false
        const u=new URL(tab.url),filter=u.searchParams.getAll('showname')
        return u.origin==='https://ybt.ssoier.cn'&&u.pathname==='/status.php'&&filter.length===1&&filter[0]===handle
      })
      if(matches.length!==1)throw Error('请在同一个浏览器窗口打开本人一本通提交记录，且只保留一个本人记录标签页。')
      const data=await chrome.tabs.sendMessage(matches[0].id,{type:'ybtVisibleRows',handle},{frameId:0})
      if(!data?.ok||!Array.isArray(data.rows)||data.rows.length>30)throw Error('未能识别一本通记录页，请刷新原站记录页后重试。')
      return {ok:true,rows:data.rows}
    }
    if(message.type==='queue'){
      if(!fromOrbit(sender.url)||!sender.tab||sender.frameId!==0||message.confirmation!=='workbench')throw Error('请在 Orbit 提交页本人确认')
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
        const tab=await openOriginal(sender.tab)
        const id=crypto.randomUUID(),expires=Date.now()+ttl
        const state={id,sourceTab:sender.tab.id,tab:tab.id,expires,phase:'checking',target:{oj:job.oj,origin:job.origin,contest:job.contest,problem:job.problem}}
        await chrome.storage.session.set({[key(tab.id)]:{...job,expires,state:'ready',confirmed:true},[pointer(tab.id)]:id,[statusKey(id)]:state})
        await chrome.tabs.update(tab.id,{url:job.destination})
        return {ok:true,jobId:id,phase:'checking',message:'已在本机后台准备原站任务。需要登录或验证时会在 Orbit 提示。'}
      }finally{queueBusy=false}
    }
    if(message.type==='control'){
      if(!validJobId(message.id)||!['focus','status','resume'].includes(message.action))return {ok:false}
      const state=await get(statusKey(message.id))
      if(!canControlJob(state,sender))return {ok:false,message:'本机请求已失效，请检查原站记录。'}
      if(message.action==='focus'){
        if(state.phase==='closed')return {ok:false,message:'原站标签页已关闭，请先核对是否曾提交。'}
        const tab=await chrome.tabs.get(state.tab)
        await chrome.tabs.update(tab.id,{active:true})
        await chrome.windows.update(tab.windowId,{focused:true})
      }
      if(message.action==='resume'){
        if(message.confirmation!=='workbench')return {ok:false,message:'请本人点击继续任务。'}
        const entry=await get(key(state.tab))
        // After the code has been consumed, never navigate back and resend it.
        if(!canResumeJob(state,entry))return {ok:false,message:'任务已发送、已过期或暂不能继续。请先核对原站记录。'}
        const next=await publish({...state,resumeCount:(state.resumeCount||0)+1,resumedAt:Date.now()},'checking')
        await chrome.tabs.update(state.tab,{url:entry.destination})
        return {ok:true,...publicJobStatus(next)}
      }
      return {ok:true,...publicJobStatus({...state,resumeAvailable:canResumeJob(state,await get(key(state.tab)))})}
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
    const scan=await get(ybtSessionKey)
    if(scan?.sourceTab===tab&&!fromOrbit(change.url))await clearYbt(scan)
    const state=await stateForTab(tab)
    if(!state||['closed','cancelled'].includes(state.phase))return
    let u;try{u=new URL(change.url)}catch{return}
    if(allowedPage(state.target,u.href))return
    if(loginPage(state.target,u.href)){
      await publish(state,'login');return
    }
    // Navigation does not prove that a submission occurred. The public
    // provider records (if available) are the only source of a verdict.
    const ready=await get(key(tab))
    if(ready?.state==='ready'&&['login','verification'].includes(state.phase))return
    if(['requested','manual','verification'].includes(state.phase))await publish(state,'returned')
    else await publish(state,'manual')
  })().catch(()=>{})
})
chrome.tabs.onRemoved.addListener(tab=>{
  void (async()=>{
    const scan=await get(ybtSessionKey)
    if(scan&&(scan.sourceTab===tab||scan.tab===tab))await clearYbt(scan)
    const state=await stateForTab(tab)
    if(state)await publish(state,'closed')
    await chrome.storage.session.remove([key(tab),pointer(tab)])
  })().catch(()=>{})
})
