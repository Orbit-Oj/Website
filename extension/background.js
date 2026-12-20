import {taskJob,fromOrbit,allowedPage} from './protocol.mjs'
let queueBusy=false
const rateKey='last-practice-job'
const consuming=new Set()
const key=id=>'job:'+id
chrome.runtime.onMessage.addListener((message,sender,reply)=>{
  ;(async()=>{
    if(message.type==='queue'){
      if(!fromOrbit(sender.url)||!sender.tab||sender.frameId!==0)throw Error('来源不受信任')
      if(queueBusy)throw Error('已有请求正在检查，请勿重复提交')
      queueBusy=true
      try{
      const last=(await chrome.storage.session.get(rateKey))[rateKey]||0
      if(Date.now()-last<40000)throw Error('请间隔至少 40 秒再提交')
      const job=taskJob(message.job)
      // No practice submission can be sent in a live Codeforces contest.
      if(job.oj==='cf'){
        const res=await fetch('https://codeforces.com/api/contest.standings?contestId='+job.contest+'&from=1&count=1',{redirect:'error',signal:AbortSignal.timeout(15000)})
        const data=await res.json()
        if(!res.ok||data.status!=='OK'||data.result?.contest?.phase!=='FINISHED')throw Error('无法确认 CF 比赛已结束，请在原站操作')
      }
      await chrome.storage.session.set({[rateKey]:Date.now()})
      const tab=await chrome.tabs.create({url:'about:blank',active:true})
      await chrome.storage.session.set({[key(tab.id)]:{...job,expires:Date.now()+10*60*1000,state:'ready'}})
      await chrome.tabs.update(tab.id,{url:job.destination})
      return {ok:true,message:'已打开原站。请在原站确认登录、核对表单并提交；返回后同步结果。'}
      }finally{queueBusy=false}
    }
    if(!sender.tab||sender.frameId!==0)throw Error('页面无效')
    const k=key(sender.tab.id),entry=(await chrome.storage.session.get(k))[k]
    if(entry&&entry.expires<Date.now()){await chrome.storage.session.remove(k);return {ok:false}}
    if(!entry||entry.state==='sent'||!allowedPage(entry,sender.url))return {ok:false}
    if(message.type==='job')return {ok:true,job:entry}
    if(message.type==='consume'){
      if(entry.state!=='ready'||consuming.has(k))throw Error('请求已使用')
      consuming.add(k)
      try{
        const current=(await chrome.storage.session.get(k))[k]
        if(!current||current.state!=='ready'||current.expires<Date.now())return {ok:false}
        // Remove code before sending. Never automatically repeat an ambiguous submit.
        await chrome.storage.session.remove(k)
        return {ok:true}
      }finally{consuming.delete(k)}
    }
    return {ok:false}
  })().then(reply,e=>reply({ok:false,message:e.message}));return true
})
chrome.tabs.onRemoved.addListener(tab=>chrome.storage.session.remove(key(tab)))
