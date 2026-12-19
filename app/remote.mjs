async function submitRemote(){
  if(!me)return login()
  const x=itemOf(active),handle=me.links[x.oj]
  if(!handle){bindingBox(x.oj);return}
  const code=validateSource($('#code').value)
  dialog('提交到 '+platName[x.oj],`<p>${h(x.id)} · ${h(handle)} · C++17</p><p>仅提交本次练习。在你已登录的原站浏览器中确认。启动后归档本次代码供受邀成员查阅，结果以原站为准。</p><small>需要桌面 Chrome/Edge 安装 Orbit 本机助手。</small><div class="actions">${ext('https://github.com/Orbit-Oj/Website/tree/main/extension','获取提交助手')}</div><label class="flex"><input type="checkbox" name="practice" required> 这是已结束的比赛题或普通练习题。</label>`,async d=>{
    check(d.get('practice')==='on','请确认用于练习')
    const nonce=uuid()
    const result=await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{window.removeEventListener('message',on);reject(Error('未收到本机助手响应。请确认已安装，或在原站提交。'))},20000)
      function on(e){if(e.source!==window||e.origin!==location.origin||e.data?.type!=='ORBIT_OJ_REPLY'||e.data.nonce!==nonce)return;clearTimeout(timer);window.removeEventListener('message',on);resolve(e.data.answer)}
      window.addEventListener('message',on)
      window.postMessage({type:'ORBIT_OJ_REQUEST',nonce,job:{oj:x.oj,id:x.id,url:x.url,handle,code}},location.origin)
    })
    check(result?.ok,result?.message||'本机助手暂时不可用')
    toast(result.message)
    await sendRequest('Submissions',request('record',{task:x.id,code,language:'C++17'}))
  },'确认发送')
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
function originalJudgeHandoffLink(item){
  const ybt=orbitReadPreview?ybtSubmitTarget(item):null
  if(ybt)return `<a class="btn primary" data-ybt-open target="_blank" rel="noopener noreferrer" href="${h(ybt)}">${ico('out',15)} 复制并去一本通提交</a>`
  const at=orbitReadPreview?atSubmitTarget(item):null
  return at?`<a class="btn primary" data-at-open="true" target="_blank" rel="noopener noreferrer" href="${h(at.url)}">${ico('out',15)} 复制并去 AtCoder 提交</a>`:problemSubmitLink(item)
}
document.addEventListener('click',event=>{
  const link=event.target.closest?.('a[data-ybt-open]')
  if(!link||!orbitReadPreview||ybtSubmitTarget(itemOf(active))!==link.href)return
  const code=$('#code')
  if(!code)return
  if(navigator.clipboard?.writeText){
    void navigator.clipboard.writeText(code.value).then(()=>toast('代码已复制，请在一本通原站粘贴并提交'),()=>toast('未能自动复制，可返回点击「复制代码」'))
  }else toast('当前浏览器不支持自动复制，可返回点击「复制代码」')
})
const atResultKey='pending-atcoder-result'
let atResultRun=false
const atResultReady=()=>!!(orbitV2Reader&&me?.links?.at&&orbitActiveCaps?.atResults===true)
function activeAtResult(){
  const p=local(atResultKey),sec=Math.floor(Date.now()/1000)
  return p&&p.handle===me?.links?.at&&typeof p.task==='string'&&typeof p.contest==='string'&&Number.isSafeInteger(p.since)&&p.since>=sec-86400&&p.since<=sec?p:null
}
function atResultButton(){
  return atResultReady()&&activeAtResult()?btn('atSync','同步刚才的 AtCoder 提交','sync'):''
}
document.addEventListener('click',event=>{
  const link=event.target.closest?.('a[data-at-open]')
  if(!link||!orbitReadPreview)return
  const at=atSubmitTarget(itemOf(active)), code=$('#code')
  if(!at||at.url!==link.href||!code)return
  if(atResultReady())save(atResultKey,{task:at.task,contest:at.contest,handle:me.links.at,since:Math.floor(Date.now()/1000),auto:false})
  if(navigator.clipboard?.writeText){
    void navigator.clipboard.writeText(code.value).then(()=>toast('代码已复制，请在 AtCoder 原站粘贴并提交'),()=>toast('未能自动复制，可返回点击「复制代码」'))
  }else toast('当前浏览器不支持自动复制，可返回点击「复制代码」')
  if(atResultReady())setTimeout(()=>{if(atResultReady()&&page==='task')render()},0)
})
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
  if(document.visibilityState==='visible')void syncAtResult(true)
}
window.addEventListener('focus',maybeSyncReturnedAtCoder)
document.addEventListener('visibilitychange',maybeSyncReturnedAtCoder)
