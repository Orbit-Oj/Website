// Orbit workspace pages. Account-specific local state uses the existing storeKey namespace.
Object.assign(paths,{
 shield:'M12 22c5-2.5 8-7 8-12V5l-8-3-8 3v5c0 5 3 9.5 8 12Zm-3-10 2 2 4-4',
 home:'M2 10.5 12 2l10 8.5M4.5 9v11a1 1 0 0 0 1 1H9v-6a3 3 0 0 1 6 0v6h3.5a1 1 0 0 0 1-1V9',
 book:'M6 3h14v15H6a2.5 2.5 0 0 0 0 5h14M3.5 20.5V6A3 3 0 0 1 6 3M8 8h8M8 12h8M18 18v4',
 list:'M8 5H6a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M9 2h6v5H9zM8 12l1 1 2-3m2 2h3M8 17l1 1 2-3m2 2h3',
 bars:'M3 20v-3m4.5 3v-6m4.5 6v-9m4.5 9V7m4.5 13V3',
 chart:'M10 3a9 9 0 1 0 11 11H10ZM14 2v8h8a9 9 0 0 0-8-8ZM10 14l-5 5',
 chat:'M12 15a7 7 0 0 1-5 .3L2 17l1.5-4A7.3 7.3 0 0 1 9 2a7.3 7.3 0 0 1 7 7M15 9a6 6 0 1 0 3 11l4 2-1.6-4A6 6 0 0 0 15 9Z',
 menu:'M3 5h18M3 12h18M3 19h18',right:'m9 6 6 6-6 6',clock:'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18ZM12 7v5l4 2',
 branch:'M6 8a3 3 0 1 1 0-6 3 3 0 0 1 0 6ZM6 8v8m0 6a3 3 0 1 1 0-6 3 3 0 0 1 0 6ZM18 8a3 3 0 1 1 0-6 3 3 0 0 1 0 6ZM18 8c0 6-12 3-12 8',
 graph:'M12 8a3 3 0 1 1 0-6 3 3 0 0 1 0 6ZM5 21a3 3 0 1 1 0-6 3 3 0 0 1 0 6ZM19 21a3 3 0 1 1 0-6 3 3 0 0 1 0 6ZM6 15l4-7m4 0 4 7m-10 3h8',
 stack:'m12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5',
 text:'M4 3v3m0-2h16v3m-8-3v16m-4 0h8',hash:'m10 3-4 18M18 3l-4 18M4 9h17M3 15h17',
 sliders:'M3 7h3m4 0h11m-18 10h10m4 0h4M10 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0ZM17 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
 cup:'M7 3h10v7a5 5 0 1 1-10 0zM7 5H3v2a5 5 0 0 0 4 5m10 0a5 5 0 0 0 4-5V5h-4m-5 10v5m-4 1h8',
 calendar:'M3 5h18v16H3zM7 3v4M17 3v4M3 10h18M8 15h2m4 0h2',
 grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
 link:'M10 14a5 5 0 0 1 0-7l3-3a5 5 0 1 1 7 7l-2 2M14 10a5 5 0 0 1 0 7l-3 3a5 5 0 0 1-7-7l2-2',
 trash:'M3 6h18M9 6V3h6v3m-9 0 1 15h10l1-15M10 10v7m4-7v7',
 up:'M12 20V4m-6 6 6-6 6 6',down:'M12 4v16m-6-6 6 6 6-6'
})
let currentList='',currentTopic='',tabForum='全部',taskReturn='bank',profileTab='overview',contestId='',taskFilter='all'
const satDay=()=>Math.floor((Date.now()+28800000)/86400000)
const prefs=()=>({font:14,indent:4,nickname:'',showTags:true,theme:'light',...local('prefs',{})})
const nameMe=()=>prefs().nickname||me?.login||'本地访客'
const itemOf=id=>id?taskSearch.get(id):undefined
const ownRecord=r=>!!me&&((r.oj==='orbit'&&r.by===me.id)||!!me.links?.[r.oj]&&me.links[r.oj].toLowerCase()===r.handle?.toLowerCase())
// Build the lookup once per refreshed record snapshot, including for large imported banks.
let lastSnapshot,solvedTasks
function acFor(id){
  if(lastSnapshot!==records){
    lastSnapshot=records
    solvedTasks=new Set(Object.values(records.records).filter(r=>r.result==='AC'&&ownRecord(r)).map(r=>itemOf(r.task)?.id||r.task))
  }
  return solvedTasks.has(id)
}
const practiceDone=id=>!!me?.links?.lg&&records.practice?.[me.id+':lg']?.handle===me.links.lg&&records.practice[me.id+':lg'].passed.includes(id)
const finished=id=>progressKeys.has('done.'+id)||acFor(id)||practiceDone(id)
const prettyDay=d=>new Date(d).toLocaleDateString('zh-CN',{month:'long',day:'numeric',weekday:'short',timeZone:'Asia/Shanghai'})
const accessUrl=(oj,id)=>({cf:'https://codeforces.com/profile/',at:'https://atcoder.jp/users/',lg:'https://www.luogu.com.cn/user/',ybt:'https://ybt.ssoier.cn/userinfo.php?name='})[oj]+encodeURIComponent(id)
const scheme=[
 ['基础算法','code','#345ae5','前缀和 数组 模拟 枚举 排序'],
 ['二分与贪心','search','#cf7311','二分 贪心 双指针 滑动窗口'],
 ['动态规划','branch','#7852ce','动态规划 DP'],
 ['图论','graph','#168b7a','图论 BFS 树 最短路 DFS'],
 ['数据结构','stack','#1985be','栈 树状数组 数据结构 线段树'],
 ['数学与数论','hash','#cb5785','数学 数论 快速幂 奇偶性'],
 ['字符串','text','#99711e','字符串 回文'],
 ['综合练习','grid','#476aca','']
]
const tagGroups=scheme.map(row=>new Set(row[3].split(' ')))
function inSection(x,index){return !scheme[index]?.[3]||x.tags.some(t=>tagGroups[index].has(t))}
// Count public homepage sections in one pass; duplicate tags in the same
// category count once. Do not retain a result across renders or data changes.
const homeCategoryMasks=new Map()
for(const [i,tags] of tagGroups.entries())if(scheme[i][3])for(const tag of tags)homeCategoryMasks.set(tag,(homeCategoryMasks.get(tag)||0)|(1<<i))
function homePublicCounts(){
  if(scheme.length>31)return scheme.map((_,i)=>bank.filter(x=>inSection(x,i)).length)
  const counts=scheme.map(row=>row[3]?0:bank.length)
  for(const item of bank){
    let mask=0
    for(const tag of item.tags)mask|=homeCategoryMasks.get(tag)||0
    while(mask){const bit=mask&-mask;counts[31-Math.clz32(bit)]++;mask^=bit}
  }
  return counts
}

function setPrefs(){
  const cfg=prefs()
  document.documentElement.dataset.theme=cfg.theme==='system'?(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'):cfg.theme
  filter.hide=!cfg.showTags
}
function matchClear(){filter={q:'',oj:'',tag:'',difficulty:'',hide:filter.hide,zone:''};taskFilter='all';localPage=1}
function stage(title,desc,tools=''){
  return `<div class="page-head bar wrap"><div><h1>${h(title)}</h1>${desc?'<p class="sub">'+h(desc)+'</p>':''}</div><div class="actions">${tools}</div></div>`
}
const more=(a,t='查看全部')=>`<button class="more" data-a="${h(a)}">${h(t)} ${ico('right',14)}</button>`
const heading=(title,extra='')=>`<div class="bar sec-title"><h2>${h(title)}</h2>${extra}</div>`
function drawer(open){
  document.body.classList.toggle('drawer-open',open)
  const nav=$('#side')
  if(!nav)return
  nav.inert=matchMedia('(max-width:820px)').matches&&!open
  $('.shell').inert=open
  document.querySelectorAll('[data-a="drawer"]').forEach(b=>b.setAttribute('aria-expanded',String(open)))
  if(open)nav.querySelector('.nav.active')?.focus()
}
// Only an explicit close of an open public mobile drawer returns focus.
function closeExplicitDrawer(){
  if(!orbitHostedFrontDoor||me||!matchMedia('(max-width:820px)').matches){drawer(false);return}
  if(!document.body.classList.contains('drawer-open'))return
  const focused=document.activeElement
  const restore=!modal.open&&(!focused||focused===document.body||focused===document.documentElement||!focused.isConnected||$('#side')?.contains(focused)||$('#shade')?.contains(focused))
  drawer(false)
  if(restore)$('[data-a=drawer]')?.focus({preventScroll:true})
}
function githubAvatarImage(id,lazy=false){
  const account=String(id??'')
  if(!/^[1-9][0-9]{0,15}$/.test(account))return ''
  return `<img class="github-avatar" src="${orbitCleanMode&&orbitNetworkLite()?'/public-github-avatar/'+account:'https://avatars.githubusercontent.com/u/'+account+'?s=80'}" alt="" referrerpolicy="no-referrer" decoding="async"${lazy?' loading="lazy"':''}>`
}
function ownAvatar(){
  const initial=Array.from(nameMe())[0]?.toUpperCase()||'访'
  return `<span aria-hidden="true">${h(initial)}</span>${githubAvatarImage(me?.id)}`
}
document.addEventListener('load',event=>{
  if(event.target instanceof HTMLImageElement&&event.target.classList.contains('github-avatar'))event.target.classList.add('loaded')
},true)
function routeShell(){
  const unread=managedMailAvailable()?0:countUnread(),highlight=page==='task'?(taskReturn==='home'?'bank':taskReturn):page
  function nav(k){
    const sel=highlight===k
    return `<button type="button" class="nav ${sel?'active':''}" data-a="nav:${k}" ${sel?'aria-current="page"':''}>${ico(pages[k][0],23)}<span>${pages[k][1]}</span>${k==='mail'&&unread?'<b class="badge">'+unread+'</b>':''}</button>`
  }
  root.innerHTML=`<div id="shade" data-a="drawer-close"></div>
  <aside id="side" aria-label="侧边导航">
    <div class="bar sidebrand"><button type="button" data-a="nav:home" aria-label="Orbit OJ 主页">${logo}</button>${icon('drawer-close','关闭菜单','close','mobile')}</div>
    <nav>${['home','bank','lists','contest','logs',...(!orbitReadPreview?['outputCompare']:[])].map(nav).join('')}<hr>${[...(showMailNav()?['forum','mail']:['forum']),...(orbitCleanMode?['tickets']:[])].map(nav).join('')}<hr>${['saved','user'].map(nav).join('')}${canOpenAdmin()?'<hr>'+nav('admin'):''}</nav>
    <div class="userbox"><button class="user flex" data-a="nav:user"><span class="avatar">${ownAvatar()}</span><span class="grow"><b class="cut">${h(nameMe())}</b><small>${me?roleName[me.role]:'访客模式'}</small></span>${ico('right',17)}</button></div>
  </aside>
  <div class="shell"><header class="mainbar"><div class="bar top">
   <div class="mobile flex">${icon('drawer','打开菜单','menu')}<button data-a="nav:home">${logo}</button></div>
   <div class="desktop flex breadcrumb"><span>Orbit OJ</span>${ico('right',14)}<b>${h(pages[page]?.[1]||'题目详情')}</b></div>
   <div class="flex quick">
   <button class="global desktop" data-a="find">${ico('search',16)} 搜索题目 <kbd>Ctrl K</kbd></button>
   ${icon('find','搜索题目','search','mobile')}
   ${update?icon('nav:user','有安装包可查看','dl'):''}
   ${me?(orbitHostedFrontDoor?btn('newLogin','新版登录'):'')+(orbitCleanMode?liveRefreshIcon():icon('refresh','同步数据','sync'))+(!showMailNav()?'':`<button class="topmail" data-a="nav:mail" aria-label="信箱">${ico('mail',20)}${unread?'<b>'+unread+'</b>':''}</button>`)+`<button class="avatar" data-a="nav:user" aria-label="个人中心">${ownAvatar()}</button>`:orbitCleanMode&&orbitV2Restoring?'<span class="sub" role="status">正在恢复 GitHub 登录…</span>':btn('login',orbitReadPreview?'登录':'登录 / 注册','user','primary')}
   </div></div></header>
   <div class="inside">${orbitReadPreview?'<p class="note space">新版 GitHub 登录 · '+(orbitCleanMode?'新数据独立保存。支持代码归档、OJ 绑定申请与审核。':orbitV2CanSubmit()?'写入联调。支持代码归档、OJ 绑定申请与审核。':mailUiAvailable()?'信箱联调。可查看已授权题库、评测记录和讨论。':'只读预览。可查看已授权题库、评测记录和讨论；私信与在线写入暂未开放。')+(mailUiAvailable()?(orbitCleanMode?' 新版信箱不继承旧信件。':' 联调信箱与正式数据隔离。'):'')+'</p>':''}${orbitCleanMode&&!me&&orbitIdentityUnavailable?'<p class="note space" role="status">已打开本地页面，暂时无法确认登录。公开题库可以先用，私有数据未加载。 '+btn('retryIdentity','重新连接','sync')+'</p>':''}<div id="orbit-catalog-status">${orbitCatalogProgress()}</div><div id="orbit-record-status">${orbitRecordsProgress()}</div><div id="view"></div></div>
  </div>`
  drawer(false)
}
document.addEventListener('keydown',e=>{
  if(e.key==='Escape')closeExplicitDrawer()
  if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'&&!modal.open){e.preventDefault();findProblem()}
})
matchMedia('(max-width:820px)').addEventListener('change',()=>drawer(false))
function findProblem(){
  if(orbitCleanMode&&orbitNetworkLite())void restorePublicCatalog()
  drawer(false)
  dialog('查找题目','<label class="search"><input autocomplete="off" autofocus id="searchEvery" aria-describedby="globalNumericHint" placeholder="CF4A、P10086、ABC350F 或原题链接"></label><small id="globalNumericHint">纯数字优先列出已收录的同号题目及 Codeforces 比赛题。可用完整题号（如 P1177、YBT1177、CF4A）或原题链接精确检索。</small><p id="public-search-scope" class="sub" hidden></p><div id="matches" class="choice-list"></div>')
  const input=$('#searchEvery')
  if(orbitHostedFrontDoor&&!me){input.setAttribute('data-public-find','');$('#public-search-scope').setAttribute('role','status')}
  input.oninput=()=>{
    const q=input.value.trim().toLowerCase()
    const matches=taskSearch.find(q),scope=$('#public-search-scope')
    const incomplete=staticGuestDirectoryIncomplete(),partial=partialPublicBank()||incomplete
    scope.hidden=!partial;scope.textContent=incomplete?staticGuestDirectoryNotice():partial?'仅搜索已载入题目，完整题库尚未加载。':''
    $('#matches').innerHTML=matches.slice(0,18).map(x=>`<button type="button" data-a="jump:${h(x.id)}" class="choice bar"><b>${h(x.title)}</b>${pill(x.id)}</button>`).join('')||(partial?'<small>已载入的题目里暂无匹配</small>':'<small>没有找到题目</small>')
  }
  input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing&&e.keyCode!==229){e.preventDefault();$('#matches button')?.click()}}
  input.oninput();input.focus()
}
// The public catalog may finish while this specific ordinary search dialog is
// open. Refresh only that result list without replacing the input or modal.
function refreshStaticGuestFindProblem(){
  if(!orbitHostedFrontDoor||me||!modal.open)return
  const input=modal.querySelector('input[data-public-find]'),matches=modal.querySelector('#matches')
  if(!input?.isConnected||!matches||!modal.querySelector('#public-search-scope')||typeof input.oninput!=='function')return
  const focused=document.activeElement,action=matches.contains(focused)?focused?.dataset?.a:null
  input.oninput()
  if(action&&(!document.activeElement||document.activeElement===document.body||document.activeElement===document.documentElement||document.activeElement===modal||!document.activeElement.isConnected)){
    const again=[...matches.querySelectorAll('button[data-a]')].find(button=>button.dataset.a===action)
    ;(again||input).focus({preventScroll:true})
  }
}
function ring(done,total){
  const n=total?Math.round(done/total*100):0
  return `<div class="ring" style="--pct:${n}%"><div><b>${n}<small>%</small></b><small>完成率</small></div></div>`
}
function profileNumbers(partial=partialPublicBank()){
  const done=bank.filter(x=>finished(x.id)).length
  return `<div class="bar counts">${partial?'':ring(done,bank.length)}<div class="grow">${partial?'<p class="sub">仅统计已载入的题目</p>':''}${[['完成题目',partial?done:done+' / '+bank.length],['我的收藏',bank.filter(x=>progressKeys.has('fav.'+x.id)).length],['代码草稿',bank.filter(x=>progressKeys.has('draft.'+x.id)).length]].map(([t,v])=>`<div class="bar"><span class="sub">${t}</span><b>${v}</b></div>`).join('')}</div></div>`
}
function platformIcon(oj){
  return oj==='cf'?'<span class="ojlogo cf"><i></i><i></i><i></i></span>':oj==='at'?'<span class="ojlogo at">AC</span>':oj==='ybt'?'<span class="ojlogo ybt">本</span>':'<span class="ojlogo lg">洛</span>'
}
const bindingName=oj=>oj==='ybt'?'信息学奥赛一本通':platName[oj]
const bindingHandle=oj=>oj==='lg'?'洛谷数字 UID':oj==='ybt'?'一本通 UID（如 Uid123456）':'原站用户名'
const ybtRecords=uid=>'https://ybt.ssoier.cn/status.php?'+new URLSearchParams({start:'0',showname:uid,showpid:'',showres:'',showlang:''})
const bindingProofField=oj=>({cf:'组织（Organization）',at:'所属（Affiliation）'})[oj]
const bindingProofReady=oj=>!!(orbitV2Reader&&orbitActiveCaps?.bindingProof&&bindingProofField(oj))
const bindingProofBusy=new Set()
function bindingProofNote(b){
  if(bindingProofReady(b.oj))return `<p>把下面的校验码临时填入原站的「${h(bindingProofField(b.oj))}」，该字段只填这串码。保存后点检查，匹配就直接绑定，可以删掉校验码或恢复原内容。</p><pre>ORBIT-${h(b.id)}</pre><div class="actions">${btn('copyBindingProof:'+b.id,'复制校验码')}${btn('checkBindingProof:'+b.id,'检查并绑定','sync')}${b.manualRequested?'':btn('requestBindingReview:'+b.id,'提交人工核对')}</div><p data-proof-status="${h(b.id)}" role="status">${b.manualRequested?'已提交人工核对，也可以继续自助检查。':'尚未检查'}</p>`
  return b.oj==='ybt'||b.oj==='lg'?'<p>此平台暂由管理员人工核对账号归属。</p>':'<p>请管理员核对本人账号。</p><pre>ORBIT-'+h(b.id.slice(0,8))+'</pre>'
}
async function runBindingProof(ticket,manual=false){
  const key=session+':'+ticket
  if(bindingProofBusy.has(key))return
  const initiated=session,who=me?.id
  const b=Object.values(records.bindings||{}).find(x=>x.id===ticket)
  const statusNode=()=>[...document.querySelectorAll('[data-proof-status]')].find(x=>x.dataset.proofStatus===ticket)
  const current=()=>session===initiated&&me?.id===who
  const report=t=>{
    if(!current())return
    const node=statusNode()
    if(node)node.textContent=t
    else toast(t)
  }
  bindingProofBusy.add(key)
  report(manual?'正在提交人工核对…':'正在检查原站公开资料…')
  try{
    const result=await orbitV2Reader.bindingProof(ticket,manual)
    if(!current())return
    if(result.bound||result.requested){
      const text=result.bound?'校验通过，已自动绑定。':'已提交人工核对。'
      report(text)
      try{
        const next=await orbitV2Reader.records()
        if(!current())return
        const updateDialog=modal.open&&modal.contains(statusNode())
        records=next
        me={...me,links:linksFor(me,records)}
        render()
        if(updateDialog&&b?.by===who)bindingBox(b.oj)
        toast(text)
      }catch{report(text+' 页面暂未更新，请稍后刷新。')}
      return
    }
    report(result.claimed?'此账号已绑定其他成员，未重复绑定。':result.matched?'校验码匹配，可进行人工核对。':'没有读到匹配的校验码。请检查字段，或提交人工核对。')
  }catch(e){
    report(({429:'检查太频繁，稍后再试',502:'暂时读不到原站资料，请稍后再试或提交人工核对',409:'申请已变更或校验已过期，请重新打开或提交人工核对'})[e.status]||'操作未完成，请稍后重试')
  }finally{bindingProofBusy.delete(key)}
}
function bindings(){
  const waiting=me&&elevated(me)?pendingBindings():[]
  return `<section class="panel binds">${heading(orbitReadPreview&&!orbitV2CanSubmit()?'OJ 账号':'绑定 OJ',waiting.length?btn(canOpenAdmin()?'nav:admin':'reviews','待审核 '+waiting.length):ico('link',18))}
    ${['cf','at','lg','ybt'].map(oj=>{
      const b=records.bindings?.[me?.id+':'+oj],handle=me?.links?.[oj],pending=b?.status==='pending'
      return `<div class="providerline flex">${platformIcon(oj)}<div class="grow"><strong>${platName[oj]}</strong><small class="cut">${h(handle|| (pending?'待核验 · '+b.handle:b?.status==='rejected'?'申请已驳回':'未绑定'))}</small></div>${btn('bind:'+oj,handle?'管理':pending?'查看':'绑定','',!handle&&!pending?'tint':'')}</div>`
    }).join('')}
    ${orbitCleanMode?'<div class="actions">'+btn('helperSetup','配置 Orbit OJ Helper','arc','tint')+'</div>':''}
    ${!me&&!orbitReadPreview?'<small class="footnote">登录小组后可绑定账号。CF 和 AtCoder 支持公开成绩同步。</small>':''}</section>`
}
function bindingBox(oj){
  check(['cf','at','lg','ybt'].includes(oj))
  const b=records.bindings?.[me?.id+':'+oj],handle=me?.links?.[oj]
  if(!me)return dialog('绑定 '+bindingName(oj),`<p>请先登录 Orbit OJ。绑定只需填写${h(bindingHandle(oj))}，由管理员核对本人身份。请勿提供原站密码。</p>${btn('login','成员登录','lock','primary')}`)
  if(handle||b?.status==='pending'){
    const uid=handle||b.handle
    dialog(bindingName(oj)+' · '+uid,`${handle?pill('已绑定','green'):bindingProofNote(b)}
      <div class="actions">${ext(accessUrl(oj,uid),'查看原站资料')}${['cf','at','ybt'].includes(oj)?ext(({cf:'https://codeforces.com/enter',at:'https://atcoder.jp/login',ybt:'https://ybt.ssoier.cn/login0.php'})[oj],'登录原站'):''}${handle&&['cf','at'].includes(oj)?btn('sync:'+oj,orbitReadPreview&&oj==='cf'?'导入 Codeforces 练习记录':'同步记录','sync'):''}${oj==='ybt'?ext(ybtRecords(uid),'原站提交记录')+(handle?ybtResultsButton():''):''}${handle&&(oj==='lg'||oj==='ybt'&&orbitActiveCaps?.ybtResults!==true)?btn('myHistory:'+oj,'导入本人记录','dl'):''}${handle&&oj==='lg'?ext('https://www.luogu.com.cn/user/'+uid+'/practice','已做题目')+(orbitActiveCaps?.luoguPracticeImport===true?btn('importLuoguPractice','导入洛谷已做题目','dl'):''):''}</div>
      <small>${oj==='lg'?'洛谷可从已打开的本人记录页面导出后导入。':oj==='ybt'?(orbitActiveCaps?.ybtResults===true?'在原站登录本人账号后，点击同步即可自动翻页，每页间隔约 6.5 秒。需要 0.9.0 版桌面助手。':'自动云同步尚未启用，可读取已打开页面的本机成绩。'):''}${oj==='ybt'?'取消后保留已经归档的历史。':'取消后将停止同步，保留已经归档的历史。'}</small>`,
      async()=>sendRequest('Submissions',request('unlink',{oj,ticket:b?.id||'legacy'})),handle?'解除绑定':'撤回申请')
    return
  }
  const id=uuid()
  dialog('绑定 '+bindingName(oj),`<label>${h(bindingHandle(oj))}<input name="handle" required maxlength="32" autocomplete="off" placeholder="${oj==='cf'?'Handle':oj==='at'?'Username':oj==='ybt'?'Uid123456':'UID'}"></label>
   <p class="sub">${bindingProofReady(oj)?'获取校验码后，将它填入原站「'+h(bindingProofField(oj))+'」，再返回检查。匹配后直接绑定；查不到可由你提交人工核对。':'提交后由管理员人工核对本人账号。无需密码。'}申请通过后，账号及组内记录会对已注册成员可见。</p>`,
   async d=>{
     const handle=validHandle(oj,d.get('handle').trim()),owner=me?.id,serial=session,form=modal.querySelector('form')
     check(!/^\.+$/.test(handle))
     await sendRequest('Submissions',request('bind',{oj,handle},id))
     if(session===serial&&me?.id===owner&&modal.open&&modal.contains(form)&&bindingProofReady(oj)&&records.bindings?.[owner+':'+oj]?.id===id)bindingBox(oj)
   },bindingProofReady(oj)?'获取校验码':'提交绑定申请')
}
function pendingBindings(){return Object.values(records.bindings||{}).filter(b=>b.status==='pending'&&(!bindingProofReady(b.oj)||b.manualRequested===true))}
function bindingReviewRows(rows){
  return rows.map(b=>`<li class="admin-row">
    <div><strong>${h(label(b.by))} · ${h(bindingName(b.oj))}</strong><small>${h(b.handle)}${bindingProofReady(b.oj)?' · '+h(bindingProofField(b.oj)):''}</small>${bindingProofReady(b.oj)?'<small data-proof-status="'+h(b.id)+'" role="status">尚未检查</small>':''}</div>
    <div class="actions"> ${ext(accessUrl(b.oj,b.handle),'原站资料')}${bindingProofReady(b.oj)?btn('checkBindingProof:'+b.id,'检查校验码','sync'):''}${b.by===me.id&&me.role!=='owner'?pill('请其他人审核'):btn('approve:'+b.id,'核对通过','ok','primary')+btn('reject:'+b.id,'驳回')}</div></li>`).join('')
}
function reviews(){
  check(me&&elevated(me))
  if(canOpenAdmin()){go('admin');return}
  dialog('账号审核',`<p>核对原站校验串或本人身份后再通过。管理员本人申请须请其他管理员或站长审核。</p><ul class="admin-list">${bindingReviewRows(pendingBindings())}</ul>`)
}

function focusCard(){
  const last=itemOf(local('recent'))
  const task=last||seeds[satDay()%seeds.length]
  return `<section class="hero daily">${art}<div class="kicker flex">${ico(last?'clock':'arc',18)} ${last?'继续上次练习':'今日一题'}</div>
    <div><h1 class="head cut">${h(task.title)}</h1><div class="desc">${h(task.id)} <span>·</span> ${h(task.level)} ${filter.hide?'':'<span>·</span> '+h(task.tags[0]||platName[task.oj])}</div></div>
    ${btn('task:'+task.id,last?'继续练习':'开始练习','next')}</section>`
}
function homePage(){
  const list=packs().slice(0,3)
  const ev=upcoming()
  const t=visibleTopics().slice(0,3)
  const sectionCounts=orbitHostedFrontDoor&&!me?homePublicCounts():null
  const incomplete=staticGuestDirectoryIncomplete(),partial=partialPublicBank()||incomplete
  $('#view').innerHTML=`<div class="bar welcome"><h1>${me?h(nameMe())+'，欢迎回来':'主页'}</h1><small>${prettyDay(Date.now())}</small></div>
   ${incomplete?'<p class="note space" role="status">'+staticGuestDirectoryNotice()+(publicCatalogStatus==='failed'?' '+btn('reloadPublic','重新加载公开题库','sync'):'')+'</p>':''}
   <div class="dash">
   <div class="maincol stack">
     ${focusCard()}
     <section class="panel sectors">${heading('算法分区',more('allbank','进入题库'))}<div class="zone-grid">
       ${scheme.map(([name,ic,tint],i)=>`<button class="zone" style="--zone:${tint}" data-a="zone:${i}"><span class="zoneicon">${ico(ic,22)}</span><span>${name}</span><small>${partial?'已载入 ':''}${sectionCounts?.[i]??bank.filter(x=>inSection(x,i)).length} 道</small></button>`).join('')}
     </div></section>
     <section class="panel">${heading('训练题单',more('nav:lists'))}${list.map((l,i)=>listLine(l,i)).join('')}</section>
     <section class="panel">${heading('最新讨论',more('nav:forum','进入讨论区'))}${t.map(topicLine).join('')||'<p class="sub">'+(me?'还没有话题，发起第一次讨论吧。':'登录后可和小组成员讨论题目、分享思路。')+'</p>'}</section>
   </div><div class="rightcol stack">
     <section class="panel stats">${heading('训练进度',more('nav:user','个人中心'))}${profileNumbers(partial)}</section>
     ${bindings()}
     <section class="panel">${heading('比赛',more('nav:contest','全部比赛'))}${ev?`<h3>${h(ev.title)}</h3><p class="sub">${eventStatus(ev)} · ${ev.duration} 分钟</p><div class="space">${btn('race:'+ev.id,'进入比赛','bars')}</div>`:`<div class="flex"><span class="zoneicon" style="--zone:#bd7712">${ico('cup',22)}</span><div><h3>个人限时练习</h3><small>自选题目与时长</small></div></div><div class="space">${btn('startRace','创建限时练习','clock','wide')}</div>`}</section>
     <section class="panel">${heading('快捷入口')}<div class="stack quicklist">${[['nav:saved','我的收藏','star'],['nav:logs','评测记录','chart'],...((mailUiAvailable()||managedMailAvailable())?[['nav:mail','站内信','mail']]:[])].map(([a,t,i])=>`<button class="bar" data-a="${a}"><span class="flex">${ico(i,17)}${t}</span>${ico('right',14)}</button>`).join('')}</div></section>
   </div></div>`
}
function personalLists(){return local('lists',[])}
function packs(){
  const group=(id,title,arr)=>({id,title,tasks:arr.filter(t=>itemOf(t)),fixed:true})
  const base=[
    group('base','从零开始 · 基础算法',['O1001','O1002','O1005','P1001','CF4A','CF71A']),
    group('dp','递推与图搜索',['O1003','O1004','CF580A','P4779']),
    group('mix','数据结构与字符串',['O1006','O1007','O1008','P3374','P3805','abc350_f'])
  ]
  return [...personalLists(),...base].map(l=>({...l,tasks:l.tasks.filter(id=>itemOf(id))}))
}
const packBy=id=>packs().find(p=>p.id===id)
function listLine(l,i){
  const n=l.tasks.filter(finished).length,k=l.tasks.length
  return `<button class="bar listline" data-a="list:${l.id}"><span class="zoneicon" style="--zone:${['#375ed9','#139377','#8053c8'][i%3]}">${ico(l.fixed?'list':'book',19)}</span>
    <span class="grow"><b class="cut">${h(l.title)}</b><small>${l.fixed?'专题':'个人'} · ${k} 道题</small></span><span class="meter"><i style="width:${k?n/k*100:0}%"></i></span><small class="mono">${n}/${k}</small>${ico('right',15)}</button>`
}
function taskLine(id,i,sort=false,done=finished(id)){
  const x=itemOf(id)
  return `<div class="taskline bar"><span class="number">${String(i+1).padStart(2,'0')}</span>
    <div class="grow">${x?`<button class="name" data-a="task:${h(id)}">${h(x.title)}</button><small>${h(id)} · ${h(x.level)}</small>`:`<b>${h(id)}</b><small>　尚未载入该题</small>`}</div>
    ${done?pill('已完成','green'):''}${sort?icon('moveUp:'+i,'上移','up')+icon('moveDown:'+i,'下移','down'):x?icon('task:'+id,'打开题目','right'):''}</div>`
}
function listsPage(){
  const pack=packBy(currentList)
  if(pack){
    const todo=pack.tasks.find(id=>!finished(id))||pack.tasks[0]
    $('#view').innerHTML=`<button class="flex link back" data-a="nav:lists">${ico('back')} 所有题单</button>
     ${stage(pack.title,'已完成 '+pack.tasks.filter(finished).length+' / '+pack.tasks.length+' 题',(!pack.fixed?btn('editList','编辑','edit')+icon('delList','删除','trash'):'')+btn('raceList','计时练习','clock')+(todo?btn('task:'+todo,'开始练习','next','primary'):''))}
     <div class="panel">${pack.tasks.map((x,i)=>taskLine(x,i,!pack.fixed)).join('')||'<small>请先载入对应的本地题包。</small>'}</div>`
    return
  }
  const groups=packs()
  $('#view').innerHTML=stage('训练题单','按顺序练习，自动记录完成进度。',btn('newList','新建题单','plus','primary'))+
    `<div class="stack"><section class="panel">${heading('专题题单')}${groups.filter(l=>l.fixed).map(listLine).join('')}</section>
    <section class="panel">${heading('我的题单',pill('本机保存'))}${groups.filter(l=>!l.fixed).map(listLine).join('')||blank('list','还没有个人题单','可从题库选择多道题，保存为练习计划。',btn('newList','新建题单','plus'))}</section></div>`
}
function picker(selected=[]){
  return `<input type="search" id="pickFilter" placeholder="查找题号、题目或标签"><div id="picker" class="choice-list"></div><small id="picked"></small><div hidden id="pickIds">${selected.map(id=>`<input type="hidden" name="tasks" value="${h(id)}">`).join('')}</div>`
}
function pickerEvents(){
  const query=$('#pickFilter'),m=$('#picker'),ids=$('#pickIds')
  const selected=new Set([...ids.children].map(input=>input.value))
  function count(){
    $('#picked').textContent='已选 '+selected.size+' 道题 · 最多展示 80 条匹配结果'
    ids.innerHTML=[...selected].map(id=>`<input type="hidden" name="tasks" value="${h(id)}">`).join('')
  }
  m.onchange=e=>{
    if(e.target.checked)selected.add(e.target.value)
    else selected.delete(e.target.value)
    count()
  }
  query.oninput=()=>{
    const choices=query.value.trim()?taskSearch.find(query.value).slice(0,80):[...[...selected].map(itemOf).filter(Boolean),...bank.slice(0,80).filter(x=>!selected.has(x.id))].slice(0,80)
    m.innerHTML=choices.map(x=>`<label class="pick flex"><input type="checkbox" value="${h(x.id)}" ${selected.has(x.id)?'checked':''}><b>${h(x.id)}</b>${h(x.title)}</label>`).join('')||'<small>没有匹配题目</small>'
  }
  query.onkeydown=e=>{if(e.key==='Enter')e.preventDefault()}
  count();query.oninput()
}
function saveLists(next){check(save('lists',next),'未保存，请检查本机空间');listsPage()}
function listEditor(edit=false,from=''){
  const l=edit?packBy(currentList):null
  check(!l?.fixed)
  dialog(edit?'编辑题单':'新建个人题单',`<label>名称<input name="title" value="${h(l?.title||'')}" required maxlength="45" placeholder="例如 本周专项训练"></label>${picker(l?.tasks||(from?[from]:[]))}`,d=>{
    const tasks=d.getAll('tasks')
    check(tasks.length>=1&&tasks.length<=200,'请选择 1 到 200 道题')
    const row={title:field(d.get('title').trim(),45),tasks,id:l?.id||uuid()}
    const arr=personalLists()
    if(l)arr[arr.findIndex(x=>x.id===row.id)]=row;else arr.unshift(row)
    check(save('lists',arr),'未保存')
    currentList=row.id;go('lists')
  },'保存题单')
  pickerEvents()
}
function addToList(id){
  const mine=personalLists()
  if(!mine.length)return listEditor(false,id)
  dialog('加入题单',mine.map(l=>`<button type="button" class="bar choice" data-a="into:${l.id}"><span>${h(l.title)}</span>${l.tasks.includes(id)?pill('已添加','green'):ico('plus')}</button>`).join('')+btn('listForTask','新建题单','plus'))
}
function deletePack(){
  const pack=packBy(currentList)
  check(pack&&!pack.fixed)
  dialog('删除题单','<p>删除「'+h(pack.title)+'」仅移除本机的题单，保留题目、代码与进度。</p>',()=>{
    const keep=personalLists().filter(l=>l.id!==currentList);currentList='';saveLists(keep)
  },'删除题单')
}
function moveInList(i,step){
  const arr=personalLists(),l=arr.find(x=>x.id===currentList),j=i+step
  if(!l||j<0||j>=l.tasks.length)return toast('已经到达边界')
  ;[l.tasks[i],l.tasks[j]]=[l.tasks[j],l.tasks[i]]
  saveLists(arr)
}

function endAt(e){return e.closed||e.start+e.duration*60000}
function eventStatus(e){
  const n=Date.now()
  return e.start>n?'未开始':n>=endAt(e)?'已结束':'进行中'
}
function races(){
  return [...local('races',[]),...Object.values(records.events||{})].sort((a,b)=>b.start-a.start)
}
function upcoming(){
  const ev=races().filter(e=>eventStatus(e)!=='已结束')
  return ev.find(e=>e.start<=Date.now())||ev.at(-1)
}
function durationLeft(e){
  const seconds=Math.max(0,Math.floor(((Date.now()<e.start?e.start:endAt(e))-Date.now())/1000))
  return [seconds/3600,seconds%3600/60,seconds%60].map(n=>String(Math.floor(n)).padStart(2,'0')).join(':')
}
function timeStrip(e){
  return `<button type="button" class="timebar bar" data-a="race:${e.id}"><span class="flex">${ico('clock')}${h(e.title)}</span><b data-countdown="${e.id}" class="mono">${durationLeft(e)}</b></button>`
}
function currentRace(){return races().find(e=>e.id===contestId)}
function timerInTask(){
  const e=currentRace()
  return taskReturn==='contest'&&e&&eventStatus(e)==='进行中'&&e.tasks.includes(active)?timeStrip(e):''
}
setInterval(()=>{
  const el=$('[data-countdown]')
  if(!el)return
  const e=currentRace();if(!e)return
  el.textContent=durationLeft(e)
  if(page==='contest'&&el.dataset.phase&&el.dataset.phase!==eventStatus(e))racePage()
},1000)
function raceEditor(shared=false,tasks=[]){
  if(shared)check(me&&elevated(me))
  const localStart=new Date(Date.now()+300000-new Date().getTimezoneOffset()*60000).toISOString().slice(0,16)
  dialog(shared?'发布小组练习赛':'创建个人限时练习',`<label>名称<input name="title" value="${h(shared?'小组练习赛':packBy(currentList)?.title||'限时训练')}" maxlength="60" required></label>
    ${shared?`<label>开始时间（本机时区）<input type="datetime-local" name="start" value="${localStart}" required></label>`:''}
    <label>时长（分钟）<input type="number" min="5" max="1440" name="duration" value="60" required></label>${picker(tasks)}
    <small>${shared?'仅使用组内已公开的题目。排名按原站在比赛期间可核对的 AC 记录统计，不使用自记成绩。':'本机计时，完成情况手动标记。不运行代码，也不影响小组排名。'}</small>`,async data=>{
      const row={title:field(data.get('title').trim(),60),duration:Number(data.get('duration')),tasks:data.getAll('tasks'),start:shared?Date.parse(data.get('start')):Date.now()}
      check(row.tasks.length&&row.tasks.length<=30,'请选择 1 到 30 道题目')
      if(shared){
        check(row.start>=Date.now(),'请将开始时间设在将来')
        check(row.tasks.every(t=>itemOf(t)&&!itemOf(t).personalOnly),'本地题包里的题目不能发布到组内')
        await sendRequest('Submissions',request('event',row))
      }else{
        contestId=uuid()
        check(save('races',[{...row,id:contestId,personal:true,marks:[]},...local('races',[])]),'本机空间不足')
        go('contest')
      }
    },shared?'发布练习赛':'开始计时')
  pickerEvents()
}
function raceRanking(e){
  const own=roster.members.map(m=>{
    const ids=linksFor(m,records)
    const solved=new Set(Object.values(records.records).filter(x=>x.origin==='query'&&!x.correctedBy&&x.result==='AC'&&ids[x.oj]&&ids[x.oj].toLowerCase()===x.handle.toLowerCase()&&Date.parse(x.time)>=e.start&&Date.parse(x.time)<endAt(e)&&e.tasks.includes(x.task)).map(x=>x.task))
    return {login:m.login,n:solved.size}
  }).filter(x=>x.n).sort((a,b)=>b.n-a.n)
  return `<section class="panel space">${heading('小组排名',pill('按原站通过题数'))}${own.map((m,i)=>`<div class="bar item"><span>${i+1}　${h(m.login)}</span><b>${m.n} / ${e.tasks.length}</b></div>`).join('')||'<small>暂未同步到比赛时段内的原站通过记录。自编题不计入排名。</small>'}</section>`
}
function racePage(){
  const e=currentRace()
  if(e){
    const status=eventStatus(e)
    $('#view').innerHTML=`<button class="flex link back" data-a="nav:contest">${ico('back')} 比赛列表</button>
    ${stage(e.title,(e.personal?'个人限时练习':'小组练习赛')+' · '+time(e.start)+' · '+e.duration+' 分钟',e.personal&&status==='进行中'?btn('finishRace','提前结束'):'')}
    <section class="panel"><div class="bar">${pill(status,status==='进行中'?'green':'blue')}<b class="mono" data-phase="${status}" data-countdown="${e.id}">${durationLeft(e)}</b></div>
    <p class="sub space">${status==='未开始'?'开赛后即可从这里进入题目。':e.personal?'本场已自记完成 '+e.marks.length+' / '+e.tasks.length+' 题':'同步原站成绩后更新排名。'}</p>
    ${status==='未开始'?'':e.tasks.map((t,i)=>`<div class="bar"><div class="grow">${taskLine(t,i,false,e.personal&&e.marks.includes(t))}</div>${e.personal&&status==='进行中'?btn('raceMark:'+t,e.marks.includes(t)?'撤销':'自记完成'):''}</div>`).join('')}</section>
    ${!e.personal&&status!=='未开始'?raceRanking(e):''}`
    return
  }
  const arr=races()
  $('#view').innerHTML=stage('比赛','创建个人限时练习，或参加小组发布的公开题练习赛。',(me&&elevated(me)?btn('publishRace','发布小组赛','bars'):'')+btn('startRace','个人限时练习','clock','primary'))+
    `<section class="panel">${heading('赛程',pill(arr.length+' 场'))}${arr.map((r,i)=>`<button data-a="race:${r.id}" class="bar taskline align-left fullwidth">
    <span class="zoneicon" style="--zone:${r.personal?'#405bdf':'#109778'}">${ico(r.personal?'clock':'cup')}</span><span class="grow"><b class="cut">${h(r.title)}</b><small>${time(r.start)} · ${r.duration} 分钟 · ${r.tasks.length} 题</small></span>
    ${pill(eventStatus(r),eventStatus(r)==='进行中'?'green':'')}${ico('right',15)}</button>`).join('')||blank('cup','暂无赛程','试试用专题题单开始一次限时训练。',btn('nav:lists','挑选题单','list'))}</section>
    <section class="panel space">${heading('原站比赛')}<div class="actions">${ext('https://codeforces.com/contests','Codeforces')}${ext('https://atcoder.jp/contests/','AtCoder')}${ext('https://www.luogu.com.cn/contest/list','洛谷')}</div></section>`
}
function markRace(id,finish=false){
  const list=local('races',[]),r=list.find(e=>e.id===contestId)
  check(r&&eventStatus(r)==='进行中','本场练习已结束')
  if(finish)r.closed=Date.now()
  else if(r.tasks.includes(id))r.marks=r.marks.includes(id)?r.marks.filter(x=>x!==id):[...r.marks,id]
  check(save('races',list),'保存失败')
  racePage()
}
function visibleTopics(){
  return Object.values(records.topics||{}).sort((a,b)=>Date.parse(b.last)-Date.parse(a.last))
}
function topicLine(t){
  return `<div class="bar taskline align-left fullwidth forum-topic"><div class="grow"><button type="button" class="topic-title actions" data-a="topic:${h(t.id)}">${pill(t.section,'blue')}${t.locked?pill('已锁定'):''}<b class="wrapany">${h(t.title)}</b></button>
  <div class="flex topic-meta">${discussionAuthor(t.by)}<small>·　${time(t.last)}</small></div></div><button type="button" class="flex sub" data-a="topic:${h(t.id)}" aria-label="查看回复">${ico('chat',16)} ${t.replies.length}</button></div>`
}
function writeTopic(forTask=''){
  if(!me)return login()
  if(!orbitDiscussionAllowed())return
  dialog('发布讨论',`<label>板块<select name="section">${options(sections.map(x=>[x,x]),forTask?'题目讨论':sections.includes(tabForum)?tabForum:'算法交流')}</select></label>
    <label>关联题目<input type="search" id="topicQuery" placeholder="搜索题号或标题" value="${h(forTask)}"><select name="problem" id="topicProblem"></select></label>
    <label>标题<input name="title" required maxlength="60"></label><label>内容<textarea name="text" maxlength="5000" required placeholder="请清楚描述思路或疑问"></textarea></label>
    <small>仅小组成员可见，内容会写入私有提交库。请勿发布尚未结束比赛的解法或个人凭据。</small>`,
    async d=>{const p={section:d.get('section'),problem:d.get('problem'),title:field(d.get('title'),60),body:validateSource(d.get('text'))}
      await sendRequest('Submissions',request('topic',p));currentTopic='';tabForum='全部';go('forum')},'发布话题')
  const query=$('#topicQuery'),choice=$('#topicProblem')
  query.oninput=()=>{
    const results=taskSearch.find(query.value).filter(x=>!x.personalOnly).slice(0,50)
    choice.innerHTML=options([['','不关联'],...results.map(x=>[x.id,x.id+' '+x.title])],query.value.trim()?results[0]?.id:'')
  }
  query.oninput()
}
function forumPage(){
  const t=records.topics?.[currentTopic]
  if(t){
    const entry=x=>`<div class="post"><div class="flex">${discussionAuthor(x.by)}<small>${time(x.at)}</small></div><p>${h(x.body)}</p></div>`
    $('#view').innerHTML=`<button class="link flex back" data-a="nav:forum">${ico('back')} 返回讨论区</button>
     ${stage(t.title,t.section+' · '+t.replies.length+' 条回复',elevated(me)?btn('lockTopic',t.locked?'解锁':'锁定讨论','lock'):'')}
     <section class="panel">${t.problem&&itemOf(t.problem)?btn('task:'+t.problem,'关联题目 '+t.problem,'book'):''}${entry(t)}${t.replies.map(entry).join('')}</section>
     ${t.locked?'<p class="note space">话题已锁定</p>':!orbitDiscussionAllowed()?'<p class="note space">当前账号可以查看讨论，但暂不能发帖或回复。</p>':'<textarea class="space" id="postText" maxlength="3000" placeholder="写下你的回复"></textarea><div class="space">'+btn('postReply','回复','sent','primary')+'</div>'}`
    return
  }
  $('#view').innerHTML=stage('讨论区','和小组成员交流题目、算法与训练安排。',btn('post','发布讨论','plus','primary'))+
    `<section class="panel"><div class="actions">${['全部',...sections].map(s=>btn('section:'+s,s,'',tabForum===s?'tint':'quiet')).join('')}</div>
    <input id="topicSearch" class="space" type="search" placeholder="搜索标题、题号或作者"><div id="threadList"></div></section>`
  const field=$('#topicSearch')
  field.oninput=()=>{
    const q=field.value.trim().toLowerCase()
    $('#threadList').innerHTML=visibleTopics().filter(x=>(tabForum==='全部'||x.section===tabForum)&&[x.title,x.problem,label(x.by)].join(' ').toLowerCase().includes(q)).map(topicLine).join('')||
      blank('chat',me?'暂无相关讨论':'登录后查看小组讨论',me?(orbitDiscussionAllowed()?'可以从题目页直接发起讨论。':'当前账号可以查看讨论，但暂不能发帖。'):'讨论内容向已注册成员开放。',me?btn('post','发起话题'):btn('login','成员登录','lock'))
  }
  field.oninput()
}

function profilePage(){
  const cfg=prefs()
  $('#view').innerHTML=`<div class="page-head bar"><h1>个人中心</h1>${me?btn('logout','退出登录'):btn('register','注册账号','plus','primary')}</div>
   <div class="tabs profile-tabs">${[['overview','个人主页'],['prefs','个人设置'],['privacy','隐私设置'],['data','备份与更新'],...(!orbitCleanMode&&me?.role==='owner'?[['members','成员管理']]:[])].map(([key,title])=>`<button data-a="profile:${key}" class="${key===profileTab?'chosen':''}">${title}</button>`).join('')}</div><div id="tabContent"></div>`
  const el=$('#tabContent')
  if(profileTab==='data'){dataPanel(el);return}
  if(profileTab==='privacy'){privacyMemberPanel(el);return}
  if(profileTab==='members'){
    if(me?.role!=='owner'){profileTab='overview';profilePage();return}
    el.innerHTML=`<section class="panel stack"><div class="bar wrap"><h2>成员管理</h2>${btn('refresh','刷新成员','sync')}</div><p class="sub">新注册用户默认为普通成员。只有服主能任免站内管理员。</p>${roster.members.map(m=>`<div class="bar wrap item"><span class="wrapany"><b>${h(m.login)}</b> ${pill(roleName[m.role])}</span>${m.role==='owner'?pill('不可修改'):btn('roleRequest:'+m.id,m.role==='admin'?'撤销管理员':'设为管理员','edit')}</div>`).join('')}</section>`
    return
  }
  if(profileTab==='overview'){
    const drafts=bank.filter(x=>progressKeys.has('draft.'+x.id))
    el.innerHTML=`<div class="dash"><div class="stack"><section class="panel"><div class="flex">
      <span class="avatar big-avatar">${ownAvatar()}</span><div class="grow"><div class="flex wrap"><h2 class="wrapany">${h(nameMe())}</h2>${memberProfilesAvailable()?icon('editMemberBio','编辑个人简介','edit'): ''}</div><small>${me?'@'+h(me.login)+' · '+roleName[me.role]:'仅保存在当前浏览器'}</small>${memberProfilesAvailable()?'<p class="member-bio">'+h(ownMemberProfile?.profile?.bio||'暂未填写个人简介')+'</p>':''}</div>
      ${icon('profile:prefs','个人设置','sliders')}</div><div class="actions space">${memberProfilesAvailable()?btn('memberProfile:'+me.id,'查看公开主页','eye'):''}${btn('nav:saved','我的收藏','star')}${mailUiAvailable()||managedMailAvailable()?btn('nav:mail','站内信','mail'):''}${btn('homebind','管理 OJ 绑定','link')}${!me?btn('login','登录账号','user','primary'):''}</div>${ownProfileStatus()}</section>
      <section class="panel">${heading('代码草稿',pill(drafts.length+' 份'))}${drafts.map((x,i)=>taskLine(x.id,i)).join('')||'<small>在题目页写下的代码将自动保存在本机。</small>'}</section></div>
      <section class="panel">${heading('我的进度')}${profileNumbers()}<div class="space">${scheme.slice(0,7).map(([name,_,color],i)=>{
        const list=bank.filter(x=>inSection(x,i)),done=list.filter(x=>finished(x.id)).length
        return `<button class="bar line-stats" data-a="zone:${i}"><span>${name}</span><span class="meter"><i style="width:${list.length?100*done/list.length:0}%;background:${color}"></i></span><small>${done} / ${list.length}</small></button>`
      }).join('')}</div></section></div>`
  }else{
    el.innerHTML=`<form id="settings" class="panel stack narrow"><h2>个人设置</h2>
      <label>本机显示昵称<input name="nickname" value="${h(cfg.nickname)}" maxlength="24" placeholder="${h(me?.login||'本地访客')}"></label>
      <small>昵称只影响本机显示。组内讨论和提交记录使用 GitHub 身份。</small>
      <label>界面主题<select name="theme">${options([['light','浅色'],['dark','深色'],['system','跟随系统']],cfg.theme)}</select></label>
      <label class="flex"><input type="checkbox" name="showTags" ${cfg.showTags?'checked':''}>练习时显示算法标签</label>
      ${orbitCleanMode?'<label class="flex"><input type="checkbox" name="networkLite" '+(orbitNetworkLite()?'checked':'')+'>弱网加速（只在需要时加载完整题库，使用本站头像缓存）</label>':''}
      <label>代码字号<select name="font">${options([12,14,16,18,20].map(v=>[v,v+' px']),cfg.font)}</select></label>
      <label>代码缩进<select name="indent">${options([[2,'2 个空格'],[4,'4 个空格'],[8,'8 个空格']],cfg.indent)}</select></label>
      <div class="actions"><button type="submit" class="btn primary">保存设置</button>${btn('resetPrefs','恢复默认')}</div></form>`
    $('#settings').onsubmit=event=>{
      event.preventDefault()
      const d=new FormData(event.currentTarget)
      if(save('prefs',{nickname:d.get('nickname').trim(),theme:d.get('theme'),showTags:d.has('showTags'),font:Number(d.get('font')),indent:Number(d.get('indent'))})){if(orbitCleanMode)setOrbitNetworkLite(d.has('networkLite'));setPrefs();render();if(orbitCleanMode&&!orbitNetworkLite())void restorePublicCatalog();toast('个人设置已保存')}
    }
  }
}
const bindingReviewsInFlight=new Set()
function bindingReviewPending(ticket){
  return bindingReviewsInFlight.has(session+':'+ticket)||[...pending.values()].some(entry=>entry.bindingTicket===ticket)
}
async function submitBindingReview(payload){
  const key=session+':'+payload.ticket
  if(bindingReviewPending(payload.ticket)){toast('这条审核已提交，请等待处理');return}
  bindingReviewsInFlight.add(key)
  try{await sendRequest('Submissions',request('review',payload))}
  finally{bindingReviewsInFlight.delete(key)}
}
function portalAction(a,k){
  if(a==='drawer')drawer(true)
  if(a==='drawer-close'){drawer(false);$('[data-a=drawer]')?.focus()}
  if(a==='find')findProblem()
  if(a==='jump'){modal.close();taskReturn=page==='task'?'bank':page;active=k;part='0';go('task')}
  if(a==='taskBack'){
    const from=catalogOrigin?.page===taskReturn?catalogOrigin:null
    if(from&&from.key!=null&&routeStack.get(from.key)?.page===taskReturn&&routeStack.get(history.state?.orbit)?.catalogOrigin===from){
      history.back()
    }else go(taskReturn,from)
  }
  if(a==='bind')bindingBox(k)
  if(a==='checkBindingProof'&&isId(k))return runBindingProof(k)
  if(a==='requestBindingReview'&&isId(k))return runBindingProof(k,true)
  if(a==='copyBindingProof'&&isId(k))return navigator.clipboard?.writeText?navigator.clipboard.writeText('ORBIT-'+k).then(()=>toast('校验码已复制'),()=>toast('复制失败，请长按选中校验码')):toast('当前浏览器无法自动复制，请长按选中校验码')
  if(a==='homebind'){go('home');$('.binds')?.scrollIntoView({block:'center'})}
  if(a==='reviews')reviews()
  if(a==='approve'||a==='reject'){
    if(bindingReviewPending(k)){toast('这条审核已提交，请等待处理');return}
    const entry=Object.values(records.bindings||{}).find(b=>b.id===k)
    if(a==='approve'&&entry?.oj==='ybt'){
      dialog('审核信息学奥赛一本通绑定',`<p>请在原站核对 UID <strong>${h(entry.handle)}</strong> 确属 ${h(label(entry.by))}，不收集密码。</p>${ext(accessUrl('ybt',entry.handle),'查看原站资料')}<label class="flex"><input name="ownership" type="checkbox" required> 我已核对本人及其一本通账号</label>`,
        async data=>{check(data.get('ownership')==='on','请先核对账号所有权');await submitBindingReview({ticket:k,accept:true,ownershipConfirmed:true})},'确认通过')
      return
    }
    return submitBindingReview({ticket:k,accept:a==='approve'}).then(()=>modal.close())
  }
  if(a==='allbank'||a==='zone'){matchClear();if(a==='zone')filter.zone=k;go('bank')}
  if(a==='progressFilter'){taskFilter=k;localPage=1;catalog()}
  if(a==='profile'){profileTab=k;if(k==='privacy'&&memberProfilesAvailable())void syncOwnMemberProfile({retry:true});profilePage();if(memberProfilesAvailable()&&!ownMemberProfile?.profile)void syncOwnMemberProfile()}
  if(a==='editMemberBio')editMemberBio()
  if(a==='memberProfileRetry')return syncOwnMemberProfile({retry:true})
  if(a==='memberProfile')openMemberProfile(k)
  if(a==='memberProfileReload'){memberProfileView=null;memberProfilePage()}
  if(a==='memberBack')go(memberReturnPage==='member'?'forum':memberReturnPage)
  if(a==='memberPrivacyOpen'){profileTab='privacy';void syncOwnMemberProfile({retry:true});go('user')}
  if(a==='memberFavoritePage'){memberFavoritePage=Number(k)||1;memberProfilePage()}
  if(a==='memberMessage')return messageMember(k)
  if(a==='resetPrefs'){save('prefs',{});setPrefs();render();toast('已恢复默认')}
  if(a==='list'){currentList=k;go('lists')}
  if(a==='newList'||a==='editList')listEditor(a==='editList')
  if(a==='delList')deletePack()
  if(a==='moveUp'||a==='moveDown')moveInList(Number(k),a==='moveUp'?-1:1)
  if(a==='addList')addToList(active)
  if(a==='listForTask')listEditor(false,active)
  if(a==='into'){
    const arr=personalLists(),l=arr.find(x=>x.id===k)
    check(l&&l.tasks.length<200)
    if(!l.tasks.includes(active))l.tasks.push(active)
    check(save('lists',arr),'保存失败');modal.close();toast('已添加到题单')
  }
  if(a==='startRace'||a==='publishRace'||a==='raceList'){
    const pack=a==='raceList'?packBy(currentList):null
    raceEditor(a==='publishRace',pack?.tasks?.slice(0,30)||[])
  }
  if(a==='race'){contestId=k;go('contest')}
  if(a==='raceMark')markRace(k)
  if(a==='finishRace')dialog('结束本场练习','<p>本场的自记进度将保留，结束后不可继续计时。</p>',()=>markRace('',true),'结束练习')
  if(a==='section'){tabForum=k;forumPage()}
  if(a==='post'||a==='postTask')writeTopic(a==='postTask'?active:'')
  if(a==='topic'){currentTopic=k;go('forum')}
  if(a==='postReply'&&orbitDiscussionAllowed()){
    const area=$('#postText'),body=validateSource(area.value)
    return sendRequest('Submissions',request('reply',{topic:currentTopic,body})).then(()=>{if(area.value===body)area.value=''})
  }
  if(a==='lockTopic'&&orbitDiscussionAllowed()&&elevated(me))return sendRequest('Submissions',request('lockTopic',{topic:currentTopic,locked:!records.topics[currentTopic].locked}))
}

// Only an opaque index enters browser history. The actual views stay in memory for this identity.
const routeStack=new Map()
let routeNumber=0,catalogOrigin=null
function rememberRoute(reset=false){
  if(reset){routeStack.clear();catalogOrigin=null}
  const key=++routeNumber
  try{
    history[reset?'replaceState':'pushState']({orbit:key},'')
    routeStack.set(key,{page,currentList,currentTopic,tabForum,contestId,profileTab,memberProfileId,memberReturnPage,memberFavoritePage,taskReturn,active,part,filter:{...filter},taskFilter,localPage,thread,y:0,catalogOrigin})
    if(routeStack.size>160)routeStack.delete(routeStack.keys().next().value)
  }catch{/* Local viewers can forbid history changes. In-app links still work. */}
}
function rememberPosition(next){
  catalogOrigin=next==='task'&&(page==='bank'||page==='saved')
    ?{key:history.state?.orbit,page,filter:{...filter},taskFilter,localPage,y:window.scrollY}
    :null
  const prior=routeStack.get(history.state?.orbit)
  if(!prior||prior.page!==page)return
  prior.y=window.scrollY
  if(page==='task')prior.part=part
  if(page==='user'&&next!=='user')prior.profileTab=profileTab
  if(page==='forum')prior.tabForum=tabForum
  if(page==='mail')prior.thread=thread
  if((page==='bank'||page==='saved')&&next==='task'){
    prior.filter={...filter};prior.taskFilter=taskFilter;prior.localPage=localPage
  }
}
window.addEventListener('popstate',e=>{
  if(modal.open)modal.close()
  const prev=routeStack.get(e.state?.orbit)
  if(!prev){
    page='home';thread=currentList=currentTopic=contestId=''
    matchClear();render();rememberRoute(true);window.scrollTo(0,0);return
  }
  memberProfileView=null
  ;({page,currentList,currentTopic,tabForum,contestId,profileTab,memberProfileId,memberReturnPage,memberFavoritePage,taskReturn,active,part,taskFilter,localPage,thread}=prev)
  catalogOrigin=prev.catalogOrigin??null
  filter={...prev.filter,hide:filter.hide}
  render();window.scrollTo(0,prev.y)
})
try{history.scrollRestoration='manual'}catch{}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change',()=>{if(prefs().theme==='system')setPrefs()})

setPrefs()
assemble()
restorePacks()
if(!orbitReadPreview)void restorePublicCatalog()
else if(orbitCleanMode)void offerOrbitNetworkMode({canPrompt:()=>!me&&!modal.open}).then(()=>{
  if(!orbitNetworkLite()||page==='bank'||page==='saved')void restorePublicCatalog()
  else if(!modal.open)render()
})
render()
rememberRoute(true)
if(!orbitReadPreview&&location.protocol==='https:'&&location.hostname==='orbit-oj.github.io'&&'serviceWorker' in navigator){
  navigator.serviceWorker.register('./sw.js').then(reg=>reg.update()).catch(()=>{})
}
if(orbitCleanMode&&'serviceWorker' in navigator){
  // Scope is limited to /app; no login pages, callbacks or /api requests.
  navigator.serviceWorker.register('/app-cache-sw.js',{scope:'/app',updateViaCache:'none'}).catch(()=>{})
}
if(!orbitCleanMode&&navigator.onLine)versions().catch(()=>{})



// This public tool has no persistent data, including when the document enters BFCache.
if(!orbitReadPreview)window.addEventListener('pagehide',outputComparePageHide)

// A restored document does not run its startup script again.
window.addEventListener('pageshow',event=>{if(event.persisted)void restoreAutomaticLogin()})
window.addEventListener('online',()=>void restoreAutomaticLogin())
modal.addEventListener('close',()=>{if(!me)void restoreAutomaticLogin()})
void restoreAutomaticLogin()
