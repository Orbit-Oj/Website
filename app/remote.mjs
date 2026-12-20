// The assistant receives only a single practice job; password, cookie and CAPTCHA
// handling remains entirely within the original judge's own browser page.
function assistantAvailable(item){
  return ['cf','at','ybt'].includes(item?.oj)&&(!orbitReadPreview||orbitCleanMode&&!!me&&orbitV2CanSubmit())
}
async function submitRemote(){
  if(!me)return login()
  const x=itemOf(active)
  check(assistantAvailable(x),'当前平台未开放本机助手')
  const handle=me.links[x.oj]
  if(!handle){bindingBox(x.oj);return}
  const code=validateSource($('#code').value), sessionAtStart=session, who=me.id
  const stillOwn=()=>session===sessionAtStart&&me?.id===who&&me?.links?.[x.oj]===handle
  dialog('本机助手 · '+platName[x.oj],`<p>${h(x.id)} · ${h(handle)} · C++17</p><p>助手打开原站，核对本人账号和题号，填写代码并在你确认后尝试提交一次。遇到登录、验证码或无法核对提交按钮时，在原站手动完成。本次不会自动归档代码。</p><small>需要桌面 Chrome/Edge 安装最新版 Orbit 本机助手。手机或未安装助手时，请使用手动提交。</small><div class="actions">${ext('https://github.com/Orbit-Oj/Website/tree/main/extension','获取提交助手')}</div><label class="flex"><input type="checkbox" name="practice" required> 这是已结束的比赛题或普通练习题。</label>`,async d=>{
    check(d.get('practice')==='on','请确认用于练习')
    check(stillOwn(),'登录账号或绑定已变化，请重新发起')
    const since=Math.floor(Date.now()/1000),nonce=uuid()
    const result=await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{window.removeEventListener('message',on);reject(Error('未收到本机助手响应。请先查看原站是否已打开，再决定是否重试。'))},25000)
      function on(e){if(e.source!==window||e.origin!==location.origin||e.data?.type!=='ORBIT_OJ_REPLY'||e.data.nonce!==nonce)return;clearTimeout(timer);window.removeEventListener('message',on);resolve(e.data.answer)}
      window.addEventListener('message',on)
      window.postMessage({type:'ORBIT_OJ_REQUEST',nonce,job:{oj:x.oj,id:x.id,url:x.url,handle,code}},location.origin)
    })
    if(!stillOwn())return
    check(result?.ok,result?.message||'本机助手暂时不可用')
    rememberOriginalAttempt(x,since)
    toast(result.message)
    if(page==='task'&&active===x.id)render()
  },'打开原站助手')
}
function ownHistory(oj){
  check(me&&['lg','ybt'].includes(oj)&&me.links[oj])
  const handle=me.links[oj]
  dialog('导入本人历史 · '+platName[oj],`<p>当前绑定 ${h(handle)}。仅接受本人获准使用的成绩记录，最多 500 条。原站未公开的代码保持未公开。</p><div class="actions">${ext(oj==='lg'?'https://www.luogu.com.cn/record/list?user='+handle:'https://ybt.ssoier.cn/status.php?showname='+handle,'打开本人原站记录')}${oj==='lg'?ext('https://www.luogu.com.cn/user/'+handle+'/practice','已做题目'):''}</div><label>记录 JSON<input type="file" name="file" accept=".json" required></label><small>本人导出的记录数据。洛谷限制自动抓取提交记录。</small>`,async d=>{
    const f=d.get('file');check(f?.size&&f.size<42000,'文件过大或为空')
    const rows=JSON.parse(await f.text())
    if(oj==='lg'&&rows?.kind==='luogu-practice'){
      check(String(rows.uid)===handle,'练习列表账号与绑定不符')
      return sendRequest('Submissions',request('practiceList',{oj,passed:rows.passed,attempted:rows.attempted}))
    }
    check(Array.isArray(rows)&&rows.length>0&&rows.length<=500)
    rows.forEach(r=>normalize(oj,handle,r))
    await sendRequest('Submissions',request('ownImport',{oj,rows}))
  },'导入本人记录')
}

function atSubmitTarget(item){
  if(item?.oj!=='at'||typeof item.url!=='string')return null
  let u
  try{u=new URL(item.url)}catch{return null}
  const ids=/^\/contests\/([A-Za-z0-9_-]{1,70})\/tasks\/([A-Za-z0-9_-]{1,70})\/?$/.exec(u.pathname)
  if(u.origin!=='https://atcoder.jp'||u.username||u.password||!ids)return null
  const url=new URL('/contests/'+ids[1]+'/submit','https://atcoder.jp')
  url.searchParams.set('taskScreenName',ids[2])
  return {url:url.href,contest:ids[1],task:ids[2]}
}
function ybtSubmitTarget(item){
  if(item?.oj!=='ybt')return null
  const pid=/^YBT([1-9]\d{0,8})$/i.exec(item.id)?.[1]
  return pid?'https://ybt.ssoier.cn/problem_show.php?pid='+pid:null
}
function cfSubmitTarget(item){
  if(item?.oj!=='cf')return null
  const m=/^CF([1-9]\d{0,8})([A-Z][A-Z0-9]{0,5})$/.exec(item.id)
  return m?'https://codeforces.com/problemset/problem/'+m[1]+'/'+m[2]:null
}
function originalTarget(item){
  return atSubmitTarget(item)?.url||cfSubmitTarget(item)||ybtSubmitTarget(item)||
    (item?.oj==='lg'&&/^[BP]\d+$/.test(item.id)?'https://www.luogu.com.cn/problem/'+item.id:null)
}
function originalJudgeHandoffLink(item){
  if(!orbitReadPreview)return problemSubmitLink(item)
  const url=originalTarget(item)
  return url?`<a class="btn primary" data-original-open target="_blank" rel="noopener noreferrer" href="${h(url)}">${ico('out',15)} 复制代码并前往原站提交</a>`:problemSubmitLink(item)
}
const atResultKey='pending-atcoder-result',cfResultKey='pending-codeforces-result'
let atResultRun=false,cfResultRun=false
const atResultReady=()=>!!(orbitV2Reader&&me?.links?.at&&orbitActiveCaps?.atResults===true)
const cfResultReady=()=>!!(orbitV2CanSubmit()&&me?.links?.cf&&orbitActiveCaps?.cfPracticeImport===true)
function recentAttempt(p,handle){
  const now=Math.floor(Date.now()/1000)
  return !!(p&&p.handle===handle&&Number.isSafeInteger(p.since)&&p.since>=now-86400&&p.since<=now)
}
function activeAtResult(){
  const p=local(atResultKey)
  return recentAttempt(p,me?.links?.at)&&typeof p.task==='string'&&typeof p.contest==='string'?p:null
}
function activeCfResult(){
  const p=local(cfResultKey)
  return recentAttempt(p,me?.links?.cf)&&/^CF[1-9]\d{0,8}[A-Z][A-Z0-9]{0,5}$/.test(p.task)?p:null
}
function atResultButton(){
  const p=activeAtResult()
  return atResultReady()&&p&&(page!=='task'||atSubmitTarget(itemOf(active))?.task===p.task)?btn('atSync','同步刚才的 AtCoder 提交','sync'):''
}
function cfResultButton(){
  const p=activeCfResult()
  return cfResultReady()&&p&&(page!=='task'||active===p.task)?btn('cfResultSync','同步刚才的 Codeforces 提交','sync'):''
}
function originalResultButtons(item){
  if(item?.oj==='at')return atResultButton()
  if(item?.oj==='cf')return cfResultButton()
  if(item?.oj==='lg'&&orbitV2Reader&&me?.links?.lg&&orbitActiveCaps?.luoguPracticeImport===true)
    return btn('importLuoguPractice','同步洛谷做题进度','sync')
  return ''
}
function rememberOriginalAttempt(item,since=Math.floor(Date.now()/1000)){
  if(!orbitReadPreview)return
  const at=atSubmitTarget(item)
  if(at&&atResultReady())save(atResultKey,{task:at.task,contest:at.contest,handle:me.links.at,since,auto:false})
  if(cfSubmitTarget(item)&&cfResultReady())save(cfResultKey,{task:item.id,handle:me.links.cf,since,auto:false})
}
document.addEventListener('click',event=>{
  const link=event.target.closest?.('a[data-original-open]')
  if(!link||!orbitReadPreview)return
  const item=itemOf(active),code=$('#code')
  if(!item||originalTarget(item)!==link.href||!code)return
  rememberOriginalAttempt(item)
  if(navigator.clipboard?.writeText){
    void navigator.clipboard.writeText(code.value).then(()=>toast('代码已复制，请在原站粘贴并提交'),()=>toast('未能自动复制，可返回点击「复制代码」'))
  }else toast('当前浏览器不支持自动复制，可返回点击「复制代码」')
  if(atResultReady()||cfResultReady())setTimeout(()=>{if(page==='task'&&active===item.id)render()},0)
})
// Compare only actual public-origin records from the bound handle and launch window.
function matchingCfRecords(state,pending){
  return Object.values(state?.records||{}).filter(r=>r.oj==='cf'&&r.origin==='query'&&
    r.task===pending.task&&String(r.handle).toLowerCase()===pending.handle.toLowerCase()&&
    Number.isFinite(Date.parse(r.time))&&Date.parse(r.time)>=pending.since*1000)
    .sort((a,b)=>Date.parse(b.time)-Date.parse(a.time))
}
async function syncCfResult(auto=false){
  const p=activeCfResult()
  if(!p||!cfResultReady()||cfResultRun)return
  if(auto&&(p.auto||Date.now()/1000-p.since<20))return
  const live=session,who=me.id,current=()=>session===live&&me?.id===who&&me?.links?.cf===p.handle
  if(auto)save(cfResultKey,{...p,auto:true})
  cfResultRun=true
  try{
    await orbitV2Reader.submit(request('sync',{oj:'cf',cursor:0}))
    if(!current())return
    const updated=await orbitV2Reader.records()
    if(!current())return
    records=updated
    const hits=matchingCfRecords(updated,p)
    if(hits.length){
      const pending=hits.some(r=>['WAIT','UNKNOWN','TESTING'].includes(r.result))
      if(!pending&&activeCfResult()?.since===p.since)save(cfResultKey,null)
      render()
      toast('找到 '+hits.length+' 条本题原站记录：'+hits.slice(0,4).map(r=>r.result).join('、')+'。详情见评测记录。'+(pending?' 尚有结果未出齐，可稍后同步。':''))
    }else toast('暂未在最近 20 条公开记录中找到本题提交，请稍后同步。')
  }catch(error){
    if(current()&&!auto)toast(error.status===429?'请求过于频繁，请稍后再试。':error.status===502?'Codeforces 暂时不可用，请稍后再试。':friendly(error))
  }finally{cfResultRun=false}
}
async function syncAtResult(auto=false){
  const pending=activeAtResult()
  if(!pending||!atResultReady()||atResultRun)return
  if(auto&&(pending.auto||Date.now()/1000-pending.since<8))return
  const live=session,who=me.id,handle=me.links.at, current=()=>session===live&&me?.id===who&&me?.links?.at===handle
  if(auto)save(atResultKey,{...pending,auto:true})
  atResultRun=true
  try{
    const hit=await orbitV2Reader.atcoderResult({id:uuid(),task:pending.task,contest:pending.contest,since:pending.since})
    if(!current())return
    if(hit.count>0){
      const updated=await orbitV2Reader.records()
      if(!current())return
      records=updated
      if(!hit.pending&&activeAtResult()?.since===pending.since)save(atResultKey,null)
      render()
    }
    toast(hit.summary)
  }catch(error){
    if(current()&&!auto)toast(error.status===502?'暂未读到 AtCoder 的公开结果，请稍后同步。':friendly(error))
  }finally{atResultRun=false}
}
function maybeSyncReturnedAtCoder(){
  if(document.visibilityState==='visible'){const at=activeAtResult(),cf=activeCfResult();if(at&&!at.auto&&(!cf||cf.auto||at.since>=cf.since))void syncAtResult(true);else if(cf&&!cf.auto)void syncCfResult(true)}
}
window.addEventListener('focus',maybeSyncReturnedAtCoder)
document.addEventListener('visibilitychange',maybeSyncReturnedAtCoder)
