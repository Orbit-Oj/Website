
const helperMinimumVersion='0.9.0'
const helperDownloadPath='/orbit-oj-helper.zip'
const helperVersionPattern=/^\d{1,4}(?:\.\d{1,4}){2,3}$/
function helperAtLeast(version,required){
  if(!helperVersionPattern.test(version))return false
  const current=version.split('.').map(Number), minimum=required.split('.').map(Number)
  for(let i=0;i<4;i++){
    const diff=(current[i]||0)-(minimum[i]||0)
    if(diff)return diff>0
  }
  return true
}
function orbitHelperDesktop(){
  const ua=navigator.userAgent
  return navigator.userAgentData?.mobile!==true&&!/Android|iPhone|iPad|iPod|Mobile|CriOS|EdgiOS/i.test(ua)&&/(?:Chrome|Chromium|Edg)\//.test(ua)
}
function probeOrbitHelper(timeout=900){
  return new Promise(resolve=>{
    const nonce=uuid()
    const copies=[]
    let timer,settle
    function done(){
      clearTimeout(timer);clearTimeout(settle);window.removeEventListener('message',receive);resolve(copies)
    }
    function receive(event){
      const info=event.data
      if(event.source!==window||event.origin!==location.origin||info?.type!=='ORBIT_OJ_HELPER_INFO'||
        info.nonce!==nonce||info.protocol!==1||typeof info.version!=='string'||!helperVersionPattern.test(info.version))return
      copies.push({version:info.version,edition:info.edition==='edge-store'?'edge-store':'zip'})
      if(copies.length>1)done()
      else settle=setTimeout(done,180)
    }
    window.addEventListener('message',receive)
    timer=setTimeout(done,timeout)
    window.postMessage({type:'ORBIT_OJ_HELPER_PROBE',nonce},location.origin)
  })
}
async function configureOrbitHelper(autoDownload){
  if(!orbitCleanMode)return
  const title='配置 Orbit OJ Helper'
  if(!orbitHelperDesktop()){
    dialog(title,'<p>本机助手需要电脑 Chrome 或 Edge。请在电脑打开主站，再点「绑定 OJ → 配置 Orbit OJ Helper」。手机仍可在原站提交。</p>')
    return
  }
  dialog(title,'<p role="status" id="helperProbeStatus">正在检测本机助手…</p>')
  const status=modal.querySelector('#helperProbeStatus')
  const copies=await probeOrbitHelper()
  const {version}=copies[0]||{}
  if(!modal.open||!modal.contains(status))return
  if(copies.length>1){
    dialog(title,'<p role="alert">检测到多个助手，请在浏览器扩展管理中停用旧版，不要卸载，以保留本地数据。刷新 Orbit OJ 后再检测。</p>')
    return
  }
  if(version&&helperAtLeast(version,helperMinimumVersion)){
    dialog(title,`<p role="status">已连接 Orbit OJ Helper ${h(version)}，无需额外配置。</p><p>使用前先绑定 OJ 账号，并在原站登录本人账号。检查和连接不会提交代码。</p>`)
    return
  }
  const edge=/Edg\//.test(navigator.userAgent), extensions=edge?'edge://extensions':'chrome://extensions'
  if(edge&&edgeStoreListing){
    dialog(title,`<p role="status">前往 Microsoft Edge 加载项安装 Orbit OJ Helper。浏览器会要求你确认。</p>
      <p>如果以前用过 ZIP 版，请先在 <code>edge://extensions</code> 停用它，不要卸载，以保留本地数据。商店版不带保险库，也不会迁移旧密码。</p>
      <p>安装后刷新 Orbit OJ，再点「配置 Orbit OJ Helper」。</p>
      <div class="actions"><a class="btn primary" href="${h(edgeStoreListing)}" target="_blank" rel="noopener noreferrer">在 Edge 加载项安装</a><a class="btn" href="${helperDownloadPath}" download="Orbit-OJ-Helper.zip">改用 ZIP</a>${btn('helperRecheck','重新检测','sync')}</div>`)
    return
  }
  const guide=edge?'https://learn.microsoft.com/en-us/microsoft-edge/extensions-chromium/getting-started/extension-sideloading':'https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked'
  dialog(title,`<p role="status">${version?'已检测到 '+h(version)+'，请更新本机助手。':'未检测到新版助手。若已安装，请确认启用并刷新页面。'}</p>
    <ol><li>下载并解压 ZIP。在地址栏打开 <code>${extensions}</code>，开启开发者模式。</li>
    <li>首次安装点「加载已解压的扩展程序」，选择包含 <code>manifest.json</code> 的文件夹。更新则覆盖原安装目录的文件，再在扩展管理中点「重新加载」；不要先卸载旧扩展。</li>
    <li>刷新 Orbit OJ，再点「配置 Orbit OJ Helper」，自动连接。</li></ol>
    <div class="actions"><a id="helperPackageDownload" class="btn primary" href="${helperDownloadPath}" download="Orbit-OJ-Helper.zip">下载 / 更新助手</a>
    ${btn('helperRecheck','重新检测','sync')}${ext(guide,'浏览器安装说明')}</div>`)
  if(autoDownload)modal.querySelector('#helperPackageDownload').click()
}
// The assistant receives only a single practice job; password, cookie and CAPTCHA
// handling remains entirely within the original judge's own browser page.
function assistantAvailable(item){
  return !/^YBTB/i.test(item?.id||'')&&['cf','at','ybt'].includes(item?.oj)&&(!orbitReadPreview||orbitCleanMode&&!!me&&orbitV2CanSubmit())
}
const assistantJobKey='latest-assistant-job'
const assistantPhaseLabels=Object.freeze({
  checking:'正在核对原站',confirm:'等待本人确认',login:'等待原站登录',verification:'等待原站验证',
  manual:'需要原站手动操作',requested:'已请求提交，等待原站结果',returned:'原站已跳转，待核对评测记录',
  cancelled:'已取消本次助手请求',closed:'原站窗口已关闭'
})
function assistantJobId(id){return typeof id==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(id)}
function activeAssistantJob(){
  if(!me)return null
  const v=local(assistantJobKey)
  return v&&assistantJobId(v.id)&&Object.hasOwn(assistantPhaseLabels,v.phase)&&
    ['cf','at','ybt'].includes(v.oj)&&typeof v.task==='string'&&v.handle===me.links?.[v.oj]&&
    Number.isSafeInteger(v.since)&&v.since<=Date.now()&&Date.now()-v.since<=600000?v:null
}
function assistantStatusMarkup(item){
  const v=activeAssistantJob()
  if(!v||item&&v.task!==item.id)return ''
  const open=!['closed','cancelled'].includes(v.phase)
  return `<div class="note assistant-status" role="status"><div class="bar wrap"><strong>${h(v.task)} · ${h(assistantPhaseLabels[v.phase])}</strong></div>
  <small>${v.phase==='verification'?'请打开真实原站标签页完成验证。若代码已填入，请在原站点击提交。':v.phase==='login'?'请在原站登录绑定的本人账号，然后返回此页继续原任务。':v.phase==='requested'||v.phase==='returned'?'提交请求或页面跳转不代表评测成功；请同步公开结果。':'当前显示本机助手状态；评测判定以原站记录为准。'}</small>
  <div class="actions">${open?btn('assistantFocus',v.phase==='verification'?'打开原站验证':v.phase==='login'?'打开原站登录':'查看原站标签页','out'):''}${v.resumeAvailable===true&&['login','verification'].includes(v.phase)?'<button type="button" class="btn primary" data-a="assistantResume" data-orbit-assistant-resume>已处理，继续原任务</button>':''}${open?btn('assistantRefresh','刷新助手状态','sync'):''}${v.oj==='cf'?cfResultButton():v.oj==='at'?atResultButton():''}</div></div>`
}
function renderAssistantStatus(){
  const box=$('#assistantStatus')
  if(box)box.innerHTML=assistantStatusMarkup(page==='task'?itemOf(active):null)
}
function applyAssistantStatus(id,phase,resumeAvailable=false){
  const v=activeAssistantJob()
  if(!v||id!==v.id||!Object.hasOwn(assistantPhaseLabels,phase))return false
  save(assistantJobKey,{...v,phase,resumeAvailable:resumeAvailable===true});renderAssistantStatus()
  if(v.phase!==phase&&['requested','returned','closed'].includes(phase)&&document.visibilityState==='visible')queueMicrotask(syncReturnedOriginalResult)
  return true
}
async function assistantRequest(type,body,timeout=6000,stillAllowed=()=>true){
  // Only the selected edition receives a job. Store messages are invisible
  // to old ZIP bridges (including releases without a configuration probe).
  const copies=await probeOrbitHelper(450)
  if(!stillAllowed())throw Error('当前账号、绑定或操作已变化，请重新发起。')
  if(copies.length>1)throw Error('检测到多个助手。请停用旧版并刷新页面后重试。')
  if(type==='ORBIT_OJ_YBT_RESULTS'&&body.action&&(!copies[0]||!helperAtLeast(copies[0].version,'0.9.0')))throw Error('请先安装或更新到 0.9.0 版 Orbit OJ Helper，并刷新本页面。')
  if(copies[0]?.edition==='edge-store')type=type.replace('ORBIT_OJ_','ORBIT_OJ_EDGE_STORE_')
  const nonce=uuid()
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{window.removeEventListener('message',on);reject(Error('未收到本机助手响应。请先查看原站窗口，勿重复提交。'))},timeout)
    function on(e){if(e.source!==window||e.origin!==location.origin||e.data?.type!=='ORBIT_OJ_REPLY'||e.data.nonce!==nonce)return;clearTimeout(timer);window.removeEventListener('message',on);resolve(e.data.answer)}
    window.addEventListener('message',on)
    window.postMessage({type,nonce,...body},location.origin)
  })
}
async function assistantControl(action,quiet=false){
  const v=activeAssistantJob()
  if(!v)return
  const live=session,who=me.id
  try{
    const r=await assistantRequest('ORBIT_OJ_CONTROL',{id:v.id,action},6000,()=>live===session&&me?.id===who&&activeAssistantJob()?.id===v.id)
    if(live!==session||me?.id!==who)return
    if(!r?.ok){if(!quiet)toast(r?.message||'助手窗口已失效，请查看原站记录。');return}
    applyAssistantStatus(r.id,r.phase,r.resumeAvailable)
  }catch(error){if(!quiet&&live===session&&me?.id===who)toast(friendly(error))}
}
window.addEventListener('message',e=>{
  if(e.source!==window||e.origin!==location.origin||e.data?.type!=='ORBIT_OJ_STATUS')return
  applyAssistantStatus(e.data.id,e.data.phase,e.data.resumeAvailable)
})
async function submitRemote(){
  if(!me)return login()
  const x=itemOf(active)
  check(assistantAvailable(x),'当前平台未开放本机助手')
  const handle=me.links[x.oj]
  if(!handle){bindingBox(x.oj);return}
  const code=validateSource($('#code').value), sessionAtStart=session, who=me.id
  const stillOwn=()=>session===sessionAtStart&&me?.id===who&&me?.links?.[x.oj]===handle
  dialog('本机助手 · '+platName[x.oj],`<p>${h(x.id)} · ${h(handle)} · C++17</p><p>助手会使用不切换焦点的本机后台标签页。在此处确认将本次代码交给原站处理一次；需要登录或验证时才提示打开原站，完成后可继续原任务。不会自动归档代码。</p><small>${x.oj==='ybt'?'一本通只协助登录和核对、填写原站表单，最后请本人在原站提交。':''}需要桌面 Chrome/Edge 安装最新版 Orbit 本机助手。手机或未安装助手时，请使用手动提交。</small><div class="actions">${orbitCleanMode?btn('helperSetup','配置 Orbit OJ Helper','arc'):ext('https://github.com/Orbit-Oj/Website/tree/main/extension','获取提交助手')}</div><label class="flex"><input type="checkbox" name="practice" required> 这是已结束的比赛题或普通练习题。</label>`,async d=>{
    check(d.get('practice')==='on','请确认用于练习')
    check(stillOwn(),'登录账号或绑定已变化，请重新发起')
    const since=Math.floor(Date.now()/1000)
    const form=modal.querySelector('form')
    const result=await assistantRequest('ORBIT_OJ_REQUEST',{job:{oj:x.oj,id:x.id,url:x.url,handle,code}},25000,()=>stillOwn()&&modal.open&&modal.contains(form))
    if(!stillOwn())return
    check(result?.ok,result?.message||'本机助手暂时不可用')
    rememberOriginalAttempt(x,since,true)
    if(assistantJobId(result.jobId)){
      save(assistantJobKey,{id:result.jobId,phase:'checking',oj:x.oj,task:x.id,handle,since:Date.now()})
      void assistantControl('status',true)
    }
    toast(result.message)
    if(page==='task'&&active===x.id)render()
  },x.oj==='ybt'?'确认准备原站表单':'确认后台提交一次')
  modal.querySelector('form button[type=submit]')?.setAttribute('data-orbit-assistant-confirm','')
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
  if(item?.oj==='lg'&&orbitV2Reader&&/^[1-9]\d{0,14}$/.test(me?.links?.lg||'')&&orbitActiveCaps?.luoguPracticeImport===true)
    return btn('importLuoguPractice','同步洛谷做题进度','sync')+ext('https://www.luogu.com.cn/user/'+me.links.lg+'/practice','查看已做题目')
  return ''
}
function rememberOriginalAttempt(item,since=Math.floor(Date.now()/1000),assistant=false){
  if(!orbitReadPreview)return
  const at=atSubmitTarget(item)
  if(at&&atResultReady())save(atResultKey,{task:at.task,contest:at.contest,handle:me.links.at,since,auto:false,...(assistant?{assistant:true}:{})})
  if(cfSubmitTarget(item)&&cfResultReady())save(cfResultKey,{task:item.id,handle:me.links.cf,since,auto:false,...(assistant?{assistant:true}:{})})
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
function canAutoSyncAssistant(p,oj){
  if(p.assistant!==true)return true
  const job=activeAssistantJob()
  if(!job||job.oj!==oj||job.handle!==p.handle)return true
  const task=oj==='at'?atSubmitTarget(itemOf(job.task))?.task:job.task
  if(task!==p.task)return true
  // Do not consume the one automatic lookup on a login/verification window
  // that has not yet reached the normal submission or return stage.
  return ['requested','returned','closed'].includes(job.phase)
}
function syncReturnedOriginalResult(){
  if(document.visibilityState!=='visible')return
  const a=activeAtResult(),c=activeCfResult()
  const at=a&&!a.auto&&canAutoSyncAssistant(a,'at')?a:null
  const cf=c&&!c.auto&&canAutoSyncAssistant(c,'cf')?c:null
  if(at&&(!cf||at.since>=cf.since))void syncAtResult(true)
  else if(cf)void syncCfResult(true)
}
function maybeSyncReturnedAtCoder(){
  if(document.visibilityState!=='visible')return
  const job=activeAssistantJob()
  if(job&&!['closed','cancelled'].includes(job.phase))void assistantControl('status',true)
  syncReturnedOriginalResult()
}
window.addEventListener('focus',maybeSyncReturnedAtCoder)
document.addEventListener('visibilitychange',maybeSyncReturnedAtCoder)

function localYbtRows(){
  const handle=me?.links?.ybt
  if(!/^Uid[1-9]\d{0,14}$/.test(handle??''))return []
  const list=local('ybt.results.'+handle,[])
  if(!Array.isArray(list))return []
  const out=[]
  for(const raw of list.slice(0,500)){
    try{out.push({...normalize('ybt',handle,raw),origin:'ybt-local',archivedBy:me.id})}catch{}
  }
  return out
}
function ybtScanButton(action,label){
  return `<button type="button" class="btn" data-a="${action}" data-orbit-ybt-results>${ico('sync',16)}${h(label)}</button>`
}
function ybtResultsButton(){
  return /^Uid[1-9]\d{0,14}$/.test(me?.links?.ybt??'')?ybtScanButton('ybtResultSync','同步一本通成绩')+(ybtCloudReady()&&Number.isSafeInteger(records.sync?.['ybt:'+me.links.ybt.toLowerCase()]?.next)?ybtScanButton('ybtResultResume','继续上次同步'):''):''
}
let ybtCloudRun=false
const ybtCloudReady=()=>!!(orbitV2Reader&&me?.links?.ybt&&orbitActiveCaps?.ybtResults===true)
async function syncYbtCloud(resume=false){
  if(ybtCloudRun||!ybtCloudReady())return
  const who=me.id,handle=validHandle('ybt',me.links.ybt),live=session
  const savedCursor=records.sync?.['ybt:'+handle.toLowerCase()]?.next
  let cursor=resume&&Number.isSafeInteger(savedCursor)?savedCursor:0
  dialog('同步一本通成绩',`<p>使用当前浏览器中已登录的本人一本通账号 ${h(handle)}，助手在后台读取记录，每页约 6.5 秒。成绩及测试点将向 Orbit OJ 成员公开，标注外站记录（本机同步），不计入比赛排名。</p><p role="status" data-ybt-cloud-status>准备读取…</p><p class="sub">若登录失效，请在原站登录本人账号后重新同步。关闭窗口停止后续翻页，已保存页面会保留。</p>`)
  const status=modal.querySelector('[data-ybt-cloud-status]')
  const current=()=>session===live&&me?.id===who&&me?.links?.ybt===handle
  const running=()=>current()&&modal.open&&modal.contains(status)
  ybtCloudRun=true
  let pages=0,count=0,notice='',next=cursor,runId=null,loginRequired=false
  const fingerprints=new Set()
  try{
    while(running()&&cursor!==null&&pages<100){
      status.textContent=`正在读取第 ${cursor/20+1} 页… 已完成 ${pages} 页，核对 ${count} 条记录。`
      const localPage=await assistantRequest('ORBIT_OJ_YBT_RESULTS',
        runId?{action:'page',runId,cursor}:{action:'start',handle,cursor},45000,running)
      if(isId(localPage?.runId))runId=localPage.runId
      if(!running())break
      if(!localPage?.ok){
        loginRequired=localPage?.code==='login_required'
        throw Error(({login_required:'未确认原站已登录本人账号，请先在一本通登录与绑定一致的账号。',filter_mismatch:'原站用户名筛选失效或出现他人记录，已停止。',page_changed:'原站页面暂不可识别，请检查原站后重试。',busy:'已有同步任务，请稍后重试。',expired:'本机同步会话已结束，请重新发起。'})[localPage?.code]||'读取原站记录失败。')
      }
      check(runId&&Array.isArray(localPage.rows)&&localPage.rows.length<=20&&localPage.rows.every(r=>r?.uid===handle)&&
        (localPage.next===null||localPage.next===cursor+20),'本机助手版本过旧或回执无效，请更新后重试。')
      const signature=JSON.stringify(localPage.rows.map(r=>r.rid).sort())
      if(fingerprints.has(signature)&&localPage.rows.length){notice='原站重复返回同一批记录，已停止。';break}
      fingerprints.add(signature)
      if(!running())break
      const hit=await orbitV2Reader.ybtResult({id:uuid(),cursor,handle,rows:localPage.rows,next:localPage.next})
      pages++;count+=hit.count;next=hit.next
      if(!running())break
      status.textContent=`已完成 ${pages} 页，核对 ${count} 条记录。${hit.summary}`
      cursor=hit.next
      // Allow the cloud write to complete before starting the next read.
      // The helper independently spaces actual upstream navigations by 6.5s.
      if(cursor!==null&&pages<100)await new Promise(resolve=>setTimeout(resolve,5500))
    }
    if(running())status.textContent=notice||`已同步 ${pages} 页，共核对 ${count} 条记录。${next===null?'已到达最后一页。':'已保存进度，可继续同步。'}`
  }catch(e){if(running())status.textContent=(e.status===429?'同步频率受限，稍后可继续。':e.message)+' 已完成 '+pages+' 页，已成功入库的记录不会丢失。'}
  finally{
    if(runId)try{await assistantRequest('ORBIT_OJ_YBT_RESULTS',{action:'stop',runId},2500)}catch{}
    try{
      if(current()){
        const updated=await orbitV2Reader.records()
        if(current()){records=updated;if(page==='logs')logPage()}
        if(running()&&next!==null&&pages>0)status.insertAdjacentHTML('afterend',ybtScanButton('ybtResultResume','继续同步'))
        if(running()&&loginRequired)status.insertAdjacentHTML('afterend','<div class="actions">'+ext('https://ybt.ssoier.cn/login0.php','登录一本通')+ybtScanButton(pages?'ybtResultResume':'ybtResultSync','登录后重试')+'</div>')
        if(running()&&status.textContent.includes('0.9.0'))status.insertAdjacentHTML('afterend','<div class="actions">'+btn('helperSetup','更新本机助手','dl')+'</div>')
      }
    }catch{if(running())status.textContent+=' 暂未刷新评测记录，可稍后手动刷新。'}
    ybtCloudRun=false
  }
}
function ybtResultSync(){
  check(me?.links?.ybt,'请先绑定并审核本人一本通账号')
  const handle=validHandle('ybt',me.links.ybt)
  if(ybtCloudReady())return syncYbtCloud()
  dialog('同步一本通成绩',`<p>自动云同步暂未启用。若需要本机读取，先打开已绑定的一本通账号 ${h(handle)} 的提交记录，再回到这里读取当前页。只保存本人已显示的成绩，不读取源码或登录信息，也不自动翻页。</p><div class="actions">${ext(ybtRecords(handle),'打开本人原站记录')}</div><p class="sub">需要最新版桌面 Orbit OJ Helper。成绩仅保留在此浏览器，不用于比赛排名。</p><button type="button" data-a="ybtResultRead" data-orbit-ybt-results class="btn primary">读取已打开的记录页</button><p role="status" class="sub" data-ybt-status></p>`)
}
async function ybtResultRead(){
  check(me?.links?.ybt,'请先绑定并审核本人一本通账号')
  const handle=validHandle('ybt',me.links.ybt),who=me.id,s=session
  const button=modal.querySelector('[data-orbit-ybt-results]'),status=modal.querySelector('[data-ybt-status]')
  check(button&&status)
  button.disabled=true
  status.textContent='正在读取已打开的记录页…'
  try{
    const answer=await assistantRequest('ORBIT_OJ_YBT_RESULTS',{handle},6000,()=>s===session&&me?.id===who&&me?.links?.ybt===handle&&modal.open&&modal.contains(button))
    if(s!==session||me?.id!==who||me?.links?.ybt!==handle||!modal.open||!modal.contains(button))return
    check(answer?.ok&&Array.isArray(answer.rows)&&answer.rows.length<=30,answer?.message||'无法读取一本通记录页。')
    const incoming=new Map()
    for(const row of answer.rows){try{incoming.set(normalize('ybt',handle,row).key,row)}catch{}}
    if(!incoming.size){status.textContent='当前页没有可同步的本人最终成绩，先在原站确认用户名筛选。';return}
    const storage='ybt.results.'+handle,persisted=new Map()
    const saved=local(storage,[])
    if(Array.isArray(saved))for(const row of saved.slice(0,500)){try{persisted.set(normalize('ybt',handle,row).key,row)}catch{}}
    const candidates=new Set()
    for(const [key,v] of incoming){
      if(persisted.has(key)||Object.hasOwn(records.records,key))continue
      persisted.set(key,v);candidates.add(v)
    }
    const kept=[...persisted.values()].sort((a,b)=>Date.parse(b.time)-Date.parse(a.time)).slice(0,500)
    const added=kept.filter(v=>candidates.has(v)).length
    if(added&&!save(storage,kept))throw Error('浏览器未能保存成绩。')
    status.textContent=added?`已同步 ${added} 条本人记录。此浏览器最多保留最近 500 条；可在「评测记录」查看。`:candidates.size?'本页未保存新记录；此浏览器已保留 500 条更新的记录。':'记录已经存在，没有重复保存。'
    if(page==='logs')logPage()
  }catch(e){if(modal.contains(status))status.textContent=e.message?.startsWith('未收到本机助手响应')?'未收到助手响应，请先配置或更新扩展。':e.message}
  finally{button.disabled=false}
}
