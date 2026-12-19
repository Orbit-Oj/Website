import {taskJob,fromOrbit,allowedPage} from './protocol.mjs'
let last=0
const key=id=>'job:'+id
chrome.runtime.onMessage.addListener((message,sender,reply)=>{
  ;(async()=>{
    if(message.type==='queue'){
      if(!fromOrbit(sender.url)||!sender.tab||sender.frameId!==0)throw Error('来源不受信任')
      if(Date.now()-last<40000)throw Error('请间隔至少 40 秒再提交')
      const job=taskJob(message.job)
      // No practice submission can be sent in a live Codeforces contest.
      if(job.oj==='cf'){
        const res=await fetch('https://codeforces.com/api/contest.standings?contestId='+job.contest+'&from=1&count=1',{redirect:'error',signal:AbortSignal.timeout(15000)})
        const data=await res.json()
        if(!res.ok||data.status!=='OK'||data.result?.contest?.phase!=='FINISHED')throw Error('无法确认 CF 比赛已结束，请在原站操作')
      }
      last=Date.now()
      const tab=await chrome.tabs.create({url:'about:blank',active:true})
      await chrome.storage.session.set({[key(tab.id)]:{...job,expires:Date.now()+10*60*1000,state:'ready'}})
      await chrome.tabs.update(tab.id,{url:job.destination})
      return {ok:true,message:'已打开原站。本机助手会核对登录账号并提示确认提交。'}
    }
    if(!sender.tab||sender.frameId!==0)throw Error('页面无效')
    const k=key(sender.tab.id),entry=(await chrome.storage.session.get(k))[k]
    if(!entry||entry.expires<Date.now()||entry.state==='sent'||!allowedPage(entry,sender.url))return {ok:false}
    if(message.type==='job')return {ok:true,job:entry}
    if(message.type==='consume'){
      if(entry.state!=='ready')throw Error('请求已使用')
      // Remove code before sending. Never automatically repeat an ambiguous submit.
      await chrome.storage.session.remove(k)
      return {ok:true}
    }
    return {ok:false}
  })().then(reply,e=>reply({ok:false,message:e.message}));return true
})
chrome.tabs.onRemoved.addListener(tab=>chrome.storage.session.remove(key(tab)))
