// Static, dependency-free workbench. Plain content is escaped before HTML rendering.
const orbitHostedLogin='https://orbit-oj-auth-lab.pages.dev/'
const orbitHostedFrontDoor=!orbitReadPreview&&location.origin==='https://orbit-oj.github.io'&&/^\/Website(?:\/|$)/.test(location.pathname)
const orbitCleanMode=orbitReadPreview&&location.pathname==='/app'
const VERSION=orbitWebVersion.version, $=s=>document.querySelector(s), root=$('#root'),modal=$('#modal'),toastNode=$('#toast')
const h=s=>String(s??'').replace(/[<>"'&]/g,c=>({'<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;','&':'&amp;'}[c]))
const paths={
 sun:'M12 18a6 6 0 100-12 6 6 0 000 12ZM12 2v2m0 16v2M2 12h2m16 0h2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42',
 moon:'M20.9 13.35A9 9 0 1110.65 3.1a7 7 0 0010.25 10.25Z',
 book:'M4 5a2 2 0 012-2h14v18H6a2 2 0 010-4h14M4 5v14M9 3v7l2-1.6L13 10V3',
 star:'m12 2 3.1 6.4 7 1-5.1 5 1.2 7-6.2-3.3-6.2 3.3 1.2-7-5.1-5 7-1Z',
 logs:'M4 12a8 8 0 118 8 8 8 0 01-6.6-3.5M4 5v7h6M12 7v5l3 2',
 mail:'M3 5h18v14H3z M3 6l9 7 9-7',
 user:'M15.8 7a3.8 3.8 0 11-7.6 0 3.8 3.8 0 017.6 0M4 21a8 7 0 0116 0',
 search:'M18 10.5A7.5 7.5 0 113 10.5a7.5 7.5 0 0115 0ZM16 16l5 5',
 next:'M5 12h14m-6-6 6 6-6 6',back:'M19 12H5m6-6-6 6 6 6',close:'M5 5l14 14m0-14L5 19',
 sync:'M21 5v6h-6M3 19v-6h6M5 8a8 8 0 0115 2M4 14a8 8 0 0015 2',
 dl:'M12 3v12m-5-5 5 5 5-5M4 15v6h16v-6',sent:'M3 11 21 3l-7 18-3-7-8-3Zm8 3L21 3',
 ok:'M21 12a9 9 0 11-18 0 9 9 0 0118 0ZM8 12l3 3 5-6',circle:'M20 12a8 8 0 11-16 0 8 8 0 0116 0Z',
 lock:'M5 10h14v11H5zM8 10V7a4 4 0 018 0v3M12 14v3',plus:'M4 12h16M12 4v16',
 edit:'M4 17 17 4l3 3L7 20H4zM14 7l3 3',out:'M11 5H4v15h15v-7M14 4h6v6M20 4l-9 9',
 eye:'M2 12Q12 -3 22 12 12 27 2 12ZM15 12a3 3 0 11-6 0 3 3 0 016 0',
 code:'m7 6-6 6 6 6M17 6l6 6-6 6m-4-15-2 18',arc:'M12 2v3M3 12H1M23 12h-2M5 5l2 2M19 5l-2 2M4 18h16M8 21h8M6 15a6 6 0 1112 0'}
const ico=(k,n=18)=>`<svg width="${n}" height="${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[k]}"/></svg>`
const logo=`<div class="brand"><svg width="35" height="35" viewBox="0 0 40 40"><circle cx="20" cy="20" r="13" fill="#435beb"/><ellipse cx="20" cy="20" rx="20" ry="7" stroke="#435beb" stroke-width="2.6" transform="rotate(-38 20 20)" fill="none"/><path d="M8 27Q19 27 31 12" stroke="white" fill="none" stroke-width="2"/><circle cx="30" cy="7" r="4" fill="#ffb331" stroke="white" stroke-width="1.5"/></svg><span>Orbit <em>OJ</em></span></div>`
const art=`<svg class="art" viewBox="0 0 470 250" aria-hidden="true">
<defs><radialGradient id="orb" cx="30%" cy="24%" r="80%"><stop stop-color="#bffbff"/><stop offset=".35" stop-color="#8bbbff"/><stop offset=".7" stop-color="#5270ee"/><stop offset="1" stop-color="#293b99"/></radialGradient><linearGradient id="ring"><stop stop-color="#72d8fd"/><stop offset=".55" stop-color="#d5faff"/><stop offset="1" stop-color="#acbbff"/></linearGradient><clipPath id="ball"><circle cx="287" cy="121" r="62"/></clipPath></defs>
<g fill="#eaf3ff">${Array.from({length:51},(_,i)=>'<circle cx="'+(22+(i*137)%439)+'" cy="'+(22+(i*39)%209)+'" r="'+(i%7===0?1.65:.8)+'" opacity="'+(.25+i%5*.12)+'"/>').join('')}</g>
<g transform="rotate(-21 287 121)" fill="none" stroke="#a2bcff"><ellipse cx="287" cy="121" rx="224" ry="104" opacity=".23"/><ellipse cx="287" cy="121" rx="173" ry="78" opacity=".4" stroke-dasharray="3 5"/><ellipse cx="287" cy="121" rx="128" ry="33" stroke-width="7" stroke="url(#ring)"/><circle cx="127" cy="92" r="9" fill="#ffba48" stroke="none"/><circle cx="438" cy="160" r="6" fill="#77efd9"/></g>
<circle cx="287" cy="121" r="62" fill="url(#orb)"/><g clip-path="url(#ball)" transform="rotate(-24 287 121)" opacity=".32" stroke="#d9eaff" fill="none">${[18,38,53,61].map(n=>'<ellipse cx="287" cy="121" rx="'+n+'" ry="62"/>').join('')}${[-48,-30,-8,15,37,52].map(n=>'<path d="M218 '+(121+n)+'q69 26 138 0"/>').join('')}</g>
<path d="M159 121a128 33 0 0 0 256 0" transform="rotate(-21 287 121)" fill="none" stroke="url(#ring)" stroke-width="7"/>
<path fill="white" d="M193 52l2 8 8 2-8 2-2 8-2-8-8-2 8-2zM369 156l2 7 7 2-7 2-2 7-2-7-7-2 7-2z"/></svg>`
let token='',me=null,mailAccess=false,roster={members:[]},records=empty('Submissions'),mail=empty('Mail'),bank=[...seeds],secret=null,allReleases=[],update=null
const startView=new URLSearchParams(location.search).get('view')
let page=!orbitReadPreview&&startView==='outputCompare'?'outputCompare':orbitCleanMode&&['bank','tickets'].includes(startView)?startView:'home',filter={q:'',oj:'',tag:'',difficulty:'',hide:false},active='',part='',thread='',localPage=1,noticeTimer
const pages={home:['home','主页'],bank:['book','题库'],outputCompare:['code','输出对比器'],lists:['list','训练题单'],contest:['bars','比赛'],logs:['chart','评测记录'],forum:['chat','讨论区'],member:['user','成员主页'],mail:['mail','站内信'],tickets:['edit','工单'],saved:['star','我的收藏'],user:['user','个人中心'],admin:['shield','管理后台']}
const roleName={owner:'站长',admin:'管理员',member:'成员'}
const storeKey=k=>(orbitCleanMode?'orbit.oauth.live.1.':'orbit.1.')+(me?.id||'guest')+'.'+k
function local(k,fallback=null){try{return JSON.parse(localStorage.getItem(storeKey(k)))??fallback}catch{return fallback}}
function save(k,v){try{localStorage.setItem(storeKey(k),JSON.stringify(v));trackProgress(k,v);queueMemberProgress(k,v);return true}catch{toast('浏览器本地空间不足，请先导出备份');return false}}
function feedbackButton(){return btn('requestFeedback','前往站务反馈','','request-feedback')}
function showMessage(target,message,feedback=false){
  target.textContent=message
  if(feedback)target.insertAdjacentHTML('beforeend',feedbackButton())
}
function showError(target,error){showMessage(target,friendly(error),error?.requestFailure===true)}
function dockToast(){
  // Native showModal puts the dialog and backdrop in the top layer.
  // Document z-index cannot put a sibling notice above that backdrop.
  const destination=modal.open?modal:document.body
  if(toastNode.parentElement!==destination)destination.insertBefore(toastNode,modal.open?modal.querySelector('form'):null)
}
function toast(s,feedback=false){
  dockToast();showMessage(toastNode,s,feedback);toastNode.hidden=false
  clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>toastNode.hidden=true,feedback?12000:4500)
}
const orbitUnavailableActions=new Set(['register','archive','remote','postTask','post','postReply','lockTopic','publishRace',
  'bind','homebind','reviews','approve','reject','roleRequest','edit','import','myHistory','sync','batch','probe'])
const orbitPreviewSubmissionActions=new Set(['archive','bind','homebind','reviews','approve','reject'])
function orbitV2CanSubmit(){return !!(orbitV2Reader&&me&&orbitActiveCaps?.submissionsWrite===true)}
const orbitDiscussionActions=new Set(['post','postTask','postReply','lockTopic'])
const orbitDiscussionOperations=new Set(['topic','reply','lockTopic'])
const orbitDiscussionAllowed=()=>!orbitReadPreview||!!(orbitCleanMode&&orbitV2CanSubmit()&&orbitActiveCaps?.discussionWrite===true&&orbitActiveCaps?.permissions?.discussionPost!==false)
const orbitManagedMailDisabled=()=>orbitCleanMode&&orbitActiveCaps?.permissions?.managedMail===false

function orbitActionAvailable(a){
  if(!orbitReadPreview)return true
  const name=String(a).split(':',1)[0]
  if(orbitDiscussionActions.has(name))return orbitDiscussionAllowed()&&(name!=='lockTopic'||elevated(me))
  if(a==='sync:cf'||a==='cfResultSync')return orbitV2CanSubmit()&&orbitActiveCaps?.cfPracticeImport===true
  if(a==='remote')return orbitV2CanSubmit()&&orbitCleanMode
  if(!orbitUnavailableActions.has(name))return true
  return orbitV2CanSubmit()&&orbitPreviewSubmissionActions.has(name)
}
const btn=(a,t,i='',cls='')=>orbitActionAvailable(a)?`<button type="button" class="btn ${cls}" data-a="${h(a)}">${i?ico(i,16):''}${h(t)}</button>`:''
const icon=(a,t,i,cls='')=>orbitActionAvailable(a)?`<button type="button" class="icon ${cls}" data-a="${h(a)}" aria-label="${h(t)}" title="${h(t)}">${ico(i)}</button>`:''
const ext=(url,t)=>`<a class="btn" target="_blank" rel="noopener noreferrer" href="${h(url)}">${h(t)} ${ico('out',15)}</a>`
const pill=(s,c='')=>`<span class="pill ${c}">${h(s)}</span>`
const label=id=>roster.members.find(m=>m.id===id)?.login||'已移除成员'
const blank=(i,t,d,buttons='')=>`<div class="blank">${ico(i,34)}<h3>${h(t)}</h3><p>${h(d)}</p>${buttons}</div>`
const time=s=>new Date(s).toLocaleString('zh-CN',{hour12:false})
const download=(file,data)=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));a.download=file;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)}
function dialog(title,html,submit,go='确认'){
  if(modal.contains(toastNode))document.body.append(toastNode)
  modal.innerHTML=`<div class="bar"><h2>${h(title)}</h2>${icon('close','关闭','close')}</div><form>${html}<div class="warn" role="alert"></div>${submit?'<button class="btn primary" type="submit">'+h(go)+'</button>':''}</form>`
  if(!modal.open)modal.showModal()
  dockToast()
  modal.querySelector('form').onsubmit=async ev=>{
    ev.preventDefault();if(!submit)return
    const f=ev.currentTarget,button=f.querySelector('[type=submit]')
    button.disabled=true;const before=button.textContent;button.textContent='处理中…'
    try{const keep=await submit(new FormData(f));if(keep!==false&&modal.contains(f))modal.close()}
    catch(e){showError(f.querySelector('.warn'),e)}
    finally{button.disabled=false;button.textContent=before}
  }
}
function friendly(e){return e?.message==='Failed to fetch'?'网络不可用，请检查 GitHub 连接。':e.message||'操作失败'}
function countUnread(){return me?Object.values(mail.threads).filter(t=>t.ids.includes(me.id)).reduce((n,t)=>n+inboxEntry(t,me.id),0):0}
function render(){
  if(page==='admin'&&!canOpenAdmin()||page==='tickets'&&!orbitCleanMode)page='home'
  const compareFocus=!orbitReadPreview?prepareOutputCompare(page,session,me?.id??null):null
  routeShell()
  document.title=(pages[page]?.[1]||(itemOf(active)?itemOf(active).id+' '+itemOf(active).title:'做题'))+' · Orbit OJ'
  if(page==='home')homePage()
  if(!orbitReadPreview&&page==='outputCompare')outputComparePage($('#view'),session,me?.id??null,compareFocus,document.documentElement.dataset.theme)
  if(page==='bank'||page==='saved')catalog()
  if(page==='task')taskPage()
  if(page==='lists')listsPage()
  if(page==='contest')racePage()
  if(page==='logs')logPage()
  if(page==='forum')forumPage()
  if(page==='mail')mailPage()
  if(page==='tickets')ticketsPage()
  if(page==='user')profilePage()
  if(page==='member')memberProfilePage()
  if(page==='admin')adminPage()
}
function go(next,catalogResume=null){
  if(page==='task'&&next!=='task'){ideLayoutTask=null;idePanelOpen=false;ideStop()}
  rememberPosition(next)
  if(page==='member'&&next!=='member')memberProfileView=null
  page=next;thread='';localPage=catalogResume?.localPage??1
  if(catalogResume){filter={...catalogResume.filter,hide:filter.hide};taskFilter=catalogResume.taskFilter}
  if(orbitCleanMode&&orbitNetworkLite()&&(page==='bank'||page==='saved'))void restorePublicCatalog()
  render();rememberRoute();window.scrollTo(0,catalogResume?.y??0)
}
function options(items,selected){return items.map(([id,text])=>`<option value="${h(id)}" ${id===selected?'selected':''}>${h(text)}</option>`).join('')}
function catalogGuestNote(){return (staticGuestDirectoryIncomplete()?staticGuestDirectoryNotice():publicCatalogStatus==='ready'?'访客可检索全部公开题号、难度、标签及原题链接；自编题、授权原卷与本机导入题面可直接阅读。':hasPublicStarter()?'当前搜索范围仅限已载入题目。':publicCatalogStatus==='loading'?'正在加载公开题目索引，请稍候…':'当前为离线自编题或公开索引暂不可用。')+' 登录后可载入小组归档、记录和信箱。'+(publicCatalogStatus==='failed'&&!hasPublicStarter()?btn('reloadPublic','重新加载公开题库','sync'):'')}
function staticGuestDirectoryIncomplete(){return orbitHostedFrontDoor&&!me&&publicCatalogStatus!=='ready'}
function staticGuestDirectoryNotice(){return publicCatalogStatus==='failed'?'完整公开题库本次加载失败，当前仅可检索已载入题目。':publicCatalogStatus==='loading'?'完整公开题库正在加载，当前仅可检索已载入题目。':'完整公开题库尚未加载，当前仅可检索已载入题目。'}

// A GitHub guest's background index load is not a route change. Keep the
// navigation shell, search input and existing controls alive; repaint only public data.
function paintStaticGuestCatalog(){
  const view=$('#view'),region=$('#rows'),picker=$('#bank-difficulty'),note=$('#static-public-guest-note')
  const focus=document.activeElement,allowFocus=!document.hidden&&!modal.open&&!document.body.classList.contains('drawer-open')
  if(!view)return
  const inPicker=allowFocus&&picker?.contains(focus),inRows=allowFocus&&region?.contains(focus)
  const scope=page==='home'?view:inRows?region:allowFocus&&note?.contains(focus)?note:null
  const action=allowFocus&&scope?.contains(focus)?focus.dataset?.a:null
  const label=action?focus.getAttribute('aria-label'):null
  const difficulty=inPicker?focus.dataset?.bankDiff:undefined
  const oldJump=region?.querySelector('.problem-page-jump')
  const oldJumpInput=oldJump?.querySelector('input[name="page"]')
  const draft=oldJumpInput?.value
  const jump=inRows&&oldJump?.contains(focus)?(focus===oldJumpInput?'input':'button'):null
  const restore=n=>{if(n&&!n.disabled&&!n.closest('[inert]')&&n.getClientRects().length){n.focus({preventScroll:true});return true}return false}
  if(page==='home'){
    homePage()
  }else{
    const tag=$('#tag')
    if(tag)tag.innerHTML=options([['','算法标签'],...[...new Set(bank.flatMap(x=>x.tags))].map(t=>[t,t])],filter.tag)
    if(picker){
      const open=picker.open
      picker.outerHTML=bankDifficultyFilter()
      bindBankDifficulty()
      $('#bank-difficulty').open=open
    }
    if(note)note.innerHTML=catalogGuestNote()
    rows()
    const nextJump=region?.querySelector('.problem-page-jump')
    const input=nextJump?.querySelector('input[name="page"]')
    if(input&&typeof draft==='string')input.value=draft
  }
  const status=$('#orbit-catalog-status')
  if(status)status.innerHTML=orbitCatalogProgress()
  // Never take focus from navigation, the retained search/filters, or a live modal.
  if(!allowFocus||document.activeElement&&document.activeElement!==document.body&&document.activeElement!==document.documentElement&&document.activeElement.isConnected)return
  let next
  if(jump){
    const current=region?.querySelector('.problem-page-jump')
    next=current?.querySelector(jump==='input'?'input[name="page"]':'button[type="submit"]')
  }else if(inPicker){
    const current=$('#bank-difficulty')
    next=difficulty===undefined?null:[...current.querySelectorAll('button[data-bank-diff]')].find(b=>b.dataset.bankDiff===difficulty)
    if(!next)next=current.querySelector('summary')
  }else if(action){
    const matches=[...scope.querySelectorAll('button[data-a]')].filter(b=>b.dataset.a===action&&b.getAttribute('aria-label')===label)
    if(matches.length===1)next=matches[0]
  }
  if(restore(next))return
  if(inPicker||inRows||action){
    const fallback=page==='home'?view.querySelector('h1'):$('#total')
    if(fallback){fallback.setAttribute('tabindex','-1');restore(fallback)}
  }
}
function catalog(){
  const fav=page==='saved'
  const opts=(key,title,values)=>`<select aria-label="${title}" id="${key}">${options([['',title],...values],filter[key])}</select>`
  const heading=fav?'我的收藏':scheme[filter.zone]?.[0]||'题库'
  $('#view').innerHTML=`<div class="page-head bar wrap"><div class="flex"><h1>${h(heading)}</h1><span class="sub" id="total"></span></div><div class="actions">${icon('hide',filter.hide?'显示标签':'隐藏标签','eye',filter.hide?'selected':'')}${btn('pack','导入题包','plus')}</div></div>
  <div class="bar wrap progress-filters"><div class="actions">${[['all','全部'],['todo','未完成'],['draft','有草稿'],['done','已完成']].map(([k,t])=>btn('progressFilter:'+k,t,'',taskFilter===k?'tint':'quiet')).join('')}</div>${btn('clear','重置筛选','sync','quiet')}</div>
  <section class="filters"><label class="search">${ico('search')}<input id="q" aria-label="搜索题目" aria-describedby="numericSearchHint" placeholder="题号、标题、标签或原题链接" value="${h(filter.q)}"></label>${opts('oj','全部平台',Object.entries(platName))}${opts('tag','算法标签',[...new Set(bank.flatMap(x=>x.tags))].map(t=>[t,t]))}${bankDifficultyFilter()}</section><small id="numericSearchHint">纯数字优先列出已收录的同号题目及 Codeforces 比赛题。可用完整题号（如 P1177、YBT1177、CF4A）或原题链接精确检索。</small><section id="rows"></section>${!me?'<div class="sub space" id="static-public-guest-note">'+catalogGuestNote()+'</div>':''}`
  for(const key of ['q','oj','tag'])$('#'+key).oninput=e=>{
    filter[key]=e.target.value
    if(key==='oj'){
      if(filter.oj&&filter.difficulty&&!filter.difficulty.startsWith(filter.oj+':'))filter.difficulty=''
      $('#bank-difficulty').outerHTML=bankDifficultyFilter()
      bindBankDifficulty()
    }
    localPage=1;rows()
  }
  bindBankDifficulty()
  rows()
}
const bankLevel=x=>String(x.level??'').normalize('NFKC').replace(/[−–]/g,'-').trim()||'暂无评定'
const bankDifficultyKey=(oj,level)=>oj+':'+level
const bankDifficultyLabel=x=>x.oj==='at'&&/^[A-Z]$/.test(bankLevel(x))?'题位 '+bankLevel(x):bankLevel(x)
const bankDifficultyOrder=['lg','cf','at','ybt','acw','orbit']
const bankDifficultyAlphabet=new Intl.Collator('zh-CN',{numeric:true})
let bankDifficultyCache
function bankDifficulties(){
  if(bankDifficultyCache?.bank===bank)return bankDifficultyCache.groups
  const groups=new Map(bankDifficultyOrder.map(oj=>[oj,new Set()]))
  for(const x of bank)groups.get(x.oj)?.add(bankLevel(x))
  const result=new Map([...groups].map(([oj,levels])=>[oj,[...levels].sort((a,b)=>{
    if(a==='暂无评定'||b==='暂无评定')return (a==='暂无评定')-(b==='暂无评定')
    const ai=lgLevels.indexOf(a),bi=lgLevels.indexOf(b)
    if(ai>=0||bi>=0)return ai<0?1:bi<0?-1:ai-bi
    return bankDifficultyAlphabet.compare(a,b)
  })]))
  bankDifficultyCache={bank,groups:result}
  return result
}
function bankDifficultyFilter(){
  const groups=[...bankDifficulties()].filter(([oj,levels])=>(!filter.oj||oj===filter.oj)&&levels.length)
  const selected=groups.flatMap(([oj,levels])=>levels.map(level=>({oj,level}))).find(x=>bankDifficultyKey(x.oj,x.level)===filter.difficulty)
  const choice=(key,label)=>`<button type="button" class="bank-diff-choice" data-bank-diff="${h(key)}" aria-pressed="${filter.difficulty===key}">${label}</button>`
  return `<details class="bank-diff" id="bank-difficulty"><summary aria-label="难度筛选${selected?'：'+h(bankDifficultyLabel(selected)):''}">${selected?problemChip(bankDifficultyLabel(selected),problemDifficultyTone(selected),'difficulty'):'<span>全部难度</span>'}<span class="bank-diff-chevron" aria-hidden="true"></span></summary>
  <div class="bank-diff-panel" aria-label="按平台筛选难度">${choice('','全部难度')}${groups.map(([oj,levels])=>`<section class="bank-diff-group" aria-labelledby="bank-diff-${oj}"><h2 id="bank-diff-${oj}">${h(platName[oj])}</h2><div class="bank-diff-options">${levels.map(level=>choice(bankDifficultyKey(oj,level),problemChip(bankDifficultyLabel({oj,level}),problemDifficultyTone({oj,level}),'difficulty'))).join('')}</div></section>`).join('')}</div></details>`
}
function bindBankDifficulty(){
  const picker=$('#bank-difficulty')
  picker.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&picker.open){e.stopPropagation();picker.open=false;picker.querySelector('summary').focus()}
  })
  picker.addEventListener('click',e=>{
    const option=e.target.closest('button[data-bank-diff]')
    if(!option)return
    filter.difficulty=option.dataset.bankDiff
    localPage=1
    picker.outerHTML=bankDifficultyFilter()
    bindBankDifficulty()
    $('#bank-difficulty summary').focus()
    rows()
  })
}
const problemChip=(label,tone,kind)=>`<span class="problem-chip chip-${tone}" data-kind="${kind}">${h(label)}</span>`
function problemDifficultyTone(x){
  const level=bankLevel(x)
  if(x.oj==='acw')return ({'简单':'green','中等':'orange','困难':'red'})[level]||'slate'
  if(x.oj==='cf'&&/^\d+$/.test(level)){
    const n=Number(level)
    return n<1200?'green':n<1600?'teal':n<1900?'blue':n<2100?'purple':n<2400?'orange':'red'
  }
  if(x.oj==='at'&&/^[A-H]$/i.test(level))return 'slate'
  if(x.oj==='lg'||x.oj==='orbit')return luoguDifficultyTone(level)
  return ({'入门':'red','普及-':'orange','普及':'gold','普及+/提高-':'green','提高':'teal','提高+/省选-':'blue','省选/NOI-':'purple','NOI/NOI+/CTS':'wine'})[level]||'slate'
}
const problemYearLabel=t=>/^(?:19|20)\d{2}年?$/.test(t)
function problemContestLabel(t){
  const m=t.trim().match(/^(NOIP|NOI|CSP[-‐‑– ]?[JS]|USACO|IOI|APIO|CTSC|CEOI|JOI|THUPC|ICPC)\s*[-‐‑– ]?\s*((?:19|20)\d{2})?\s*年?\s*(提高组|普及组|入门组)?$/i)
  if(!m)return null
  return {name:m[1].toUpperCase().replace(/^CSP[-‐‑– ]?([JS])$/,'CSP-$1'),year:m[2],division:m[3]}
}
function problemContestTags(x){
  const result=[],bracket=x.title.match(/^[\[【]([^\]】]{1,60})[\]】]/)?.[1]||''
  const fromTitle=problemContestLabel(bracket)
  const fromTags=x.tags.map(problemContestLabel).filter(Boolean)
  const published=fromTags.find(t=>t.division)||fromTags[0]||fromTitle
  const year=published?.year||(fromTitle?.name===published?.name?fromTitle?.year:'')||x.tags.find(problemYearLabel)?.replace(/年$/,'')
  if(published)result.push(problemChip(published.name+(published.division?' '+published.division:''),'teal','contest'))
  else if(x.oj==='cf'){
    const m=x.url?.match(/^https:\/\/codeforces\.com\/(?:problemset\/problem\/|contest\/)(\d+)\//)||x.id.match(/^CF(\d+)[A-Z]/i)
    if(m)result.push(problemChip('CF #'+m[1],'teal','contest'))
  }else if(x.oj==='at'){
    const m=x.url?.match(/^https:\/\/atcoder\.jp\/contests\/([\w.-]{1,28})\/tasks\//)
    if(m)result.push(problemChip(m[1].toUpperCase(),'teal','contest'))
  }
  if(year)result.push(problemChip(year,'blue','year'))
  return result.join('')
}
function problemAlgorithmTags(x){
  if(filter.hide)return ''
  const palette=['blue','plum','cyan','leaf','sand']
  return x.tags.filter(t=>!problemYearLabel(t)&&!problemContestLabel(t)).slice(0,4).map(t=>{
    let key=0
    for(const c of t)key=(key*31+c.codePointAt(0))>>>0
    return problemChip(t,palette[key%palette.length],'algorithm')
  }).join('')
}
function problemPageNumbers(current,total){
  if(total<=7)return Array.from({length:total},(_,i)=>i+1)
  if(current<=4)return [1,2,3,4,5,null,total]
  if(current>=total-3)return [1,null,total-4,total-3,total-2,total-1,total]
  return [1,null,current-1,current,current+1,null,total]
}
function problemPagination(current,total){
  const button=(target,label,aria,disabled=false,active=false)=>`<button type="button" class="problem-page-button" data-a="bankPage:${target}" aria-label="${aria}"${active?' aria-current="page"':''}${disabled?' disabled':''}>${label}</button>`
  return `<nav class="problem-pagination" aria-label="题库分页"><div class="problem-page-buttons">${button(current-1,'‹','上一页',current===1)}${problemPageNumbers(current,total).map(n=>n===null?'<span class="problem-page-gap" aria-hidden="true">…</span>':button(n,n,'第 '+n+' 页',false,n===current)).join('')}${button(current+1,'›','下一页',current===total)}</div><form class="problem-page-jump"><span class="sub">共 ${total} 页</span><input type="number" name="page" min="1" max="${total}" step="1" required inputmode="numeric" placeholder="${current}" aria-label="跳转页码"><button type="submit" class="problem-page-button">跳转</button></form></nav>`
}
function goProblemPage(target){
  if(!Number.isSafeInteger(target)||target===localPage)return
  localPage=target
  rows()
  const top=$('#total')
  top.setAttribute('tabindex','-1')
  top.focus({preventScroll:true})
  top.scrollIntoView({block:'center'})
}
function rows(){
  const source=taskSearch.browse(filter.q)
  let list
  if(orbitHostedFrontDoor&&!me&&page==='bank'&&taskFilter==='all'){
    const {zone,oj,tag,difficulty}=filter,section=zone!=null&&zone!==''&&!!scheme[zone]?.[3]
    // Rows only consumes length and slice; never mutate this read-only view or retain a match cache.
    list=!section&&!oj&&!tag&&!difficulty?source:source.filter(x=>(!oj||oj===x.oj)&&(!tag||x.tags.includes(tag))&&(!section||inSection(x,zone))&&(!difficulty||difficulty===bankDifficultyKey(x.oj,bankLevel(x))))
  }else{
    list=source.filter(x=>(filter.zone==null||inSection(x,filter.zone))&&
    (taskFilter==='all'||taskFilter==='done'&&finished(x.id)||taskFilter==='draft'&&progressKeys.has('draft.'+x.id)||taskFilter==='todo'&&!finished(x.id))&&
    (page!=='saved'||progressKeys.has('fav.'+x.id))&&(!filter.oj||filter.oj===x.oj)&&(!filter.tag||x.tags.includes(filter.tag))&&(!filter.difficulty||filter.difficulty===bankDifficultyKey(x.oj,bankLevel(x))))
  }
  const incomplete=staticGuestDirectoryIncomplete(),partial=partialPublicBank()||incomplete
  $('#total').textContent=partial?'已载入范围：'+list.length+' 道匹配':list.length+' 道'
  const acwNumber=acwingNumber(filter.q)||(filter.oj==='acw'&&/^[1-9]\d{0,8}$/.test(filter.q.trim())?filter.q.trim():null)
  if(page==='bank'&&!list.length&&acwNumber&&(!filter.oj||filter.oj==='acw')){
    localPage=1
    const original=ext('https://www.acwing.com/problem/content/'+acwNumber+'/','前往 AcWing 原题')
    const loaded=taskSearch.get('ACW'+acwNumber)
    if(loaded?.oj==='acw'&&acwingNumber(loaded.id)===acwNumber){
      $('#rows').innerHTML=blank('search','AcWing '+acwNumber+' 已收录，当前筛选无匹配','已载入的题库中存在这道题，请调整算法分区、标签、难度或练习进度等筛选条件。',btn('clear','重置筛选')+original)
    }else if(publicCatalogStatus==='ready'&&!partialPublicBank()){
      $('#rows').innerHTML=blank('out','AcWing '+acwNumber+' 未收录','可以去 AcWing 核对题号并查看原题。本站不自动抓取题面。',original)
    }else{
      const loading=publicCatalogStatus==='loading',failed=publicCatalogStatus==='failed'
      const message=loading?'完整公开题库仍在加载，暂时无法确认是否收录。':failed?'完整公开题库本次加载失败，暂时无法确认是否收录。':'完整公开题库尚未加载，暂时无法确认是否收录。'
      $('#rows').innerHTML=blank('out','AcWing '+acwNumber+' 暂无法确认是否收录',message,(loading?'':btn('reloadPublic',failed?'重试加载完整题库':'加载完整题库','sync'))+original)
    }
    return
  }
  if(!list.length){localPage=1;$('#rows').innerHTML=blank('search',partial?'已载入的题目里暂无匹配':'没有找到题目',incomplete?staticGuestDirectoryNotice()+'此题可能仍在完整题库中。':partial?'完整题库尚未加载，此题可能仍在完整题库中。':'试试更换关键词或调整筛选条件。',btn('clear','重置筛选'));return}
  const size=25,totalPages=Math.ceil(list.length/size)
  localPage=Math.max(1,Math.min(localPage,totalPages))
  $('#rows').innerHTML=`<div class="table problem-table"><div class="row thead"><span></span><span>题目与标签</span><span>难度</span><span>收藏</span></div>${list.slice((localPage-1)*size,localPage*size).map(x=>{
    const fav=local('fav.'+x.id),done=finished(x.id),work=local('draft.'+x.id)
    return `<div class="row"><span class="status ${done?'done':work?'work':''}" title="${done?'已完成':work?'有草稿':'未练习'}">${ico(done?'ok':work?'edit':'circle',16)}</span><div class="problem-cell"><button class="name" data-a="task:${h(x.id)}"><span class="problem-title-id mono">${h(x.id)}</span> ${h(x.title)}<span class="idx">${sourceType(x)}</span></button><div class="problem-tags">${problemChip(platName[x.oj],'slate','origin')}${problemContestTags(x)}${problemAlgorithmTags(x)}</div></div><div class="problem-level">${problemChip(bankDifficultyLabel(x),problemDifficultyTone(x),'difficulty')}</div>${icon('fav:'+x.id,fav?'取消收藏':'收藏','star','star '+(fav?'on':''))}</div>`
  }).join('')}</div>${totalPages>1?problemPagination(localPage,totalPages):''}`
  const jump=$('.problem-page-jump')
  if(jump)jump.onsubmit=e=>{e.preventDefault();goProblemPage(jump.elements.namedItem('page').valueAsNumber)}
}

let statusLine='',statusFailed=false,pending=new Map(),session=0
const operationNames={
  record:'代码归档',edit:'记录修订',practiceList:'练习列表导入',ownImport:'历史记录导入',
  import:'成绩导入',sync:'成绩同步',bind:'绑定申请',review:'绑定审核',unlink:'解除绑定',
  topic:'发布讨论',reply:'回复讨论',lockTopic:'讨论锁定状态更新',event:'发布比赛',
  key:'信箱公钥登记',send:'发送私信',read:'同步已读进度',probe:'写入自检'
}
function requestOperation(req){return operationNames[req.op]||'请求'}
function requestFailure(name){return name+'操作执行失败，可以通过以下渠道反馈：讨论区 → 站务反馈'}
function setRequestStatus(message,failed=false,notify=true){
  statusLine=message;statusFailed=failed
  if(notify)toast(message,failed)
}
function requestStatusMarkup(){
  const active=[...new Set([...pending.values()].map(item=>item.name))]
  const waiting=active.filter(name=>statusLine!==name+'执行中…')
  const current=waiting.length?'正在执行：'+waiting.join('、'):''
  return [statusLine||(current?'':'还没有操作状态'),current].filter(Boolean).map(x=>'<p class="sub">'+h(x)+'</p>').join('')+(statusFailed?feedbackButton():'')
}
const registrationIssue='https://github.com/Orbit-Oj/Website/issues/new?'+new URLSearchParams({title:'[Orbit] register v1',body:'orbit.registration.v1'}).toString()
const registrationStatus='https://github.com/Orbit-Oj/Website/issues?q='+encodeURIComponent('is:issue author:@me "[Orbit] register v1"')
const inviteAccept='https://github.com/orgs/Orbit-Oj/invitation'
const personalTokenUrl='https://github.com/settings/personal-access-tokens/new?name=Orbit-OJ&target_name=Orbit-Oj&expires_in=90&contents=read&issues=write'
function register(useLegacy=false){
  if(orbitReadPreview){orbitV2Login();return}
  if(orbitHostedFrontDoor&&!useLegacy){openHostedLogin();return}
  dialog('注册 Orbit OJ',`<p>开放注册：使用本人 GitHub 账号，无需邀请码或站长逐人审核。</p>
  <div class="note">注册申请会公开显示 GitHub 用户名。不要在申请中填写任何 Token、密码或 OJ 凭证。所有已注册成员可查看组内提交代码、记录和共享信箱会话元数据；信件正文加密。</div>
  <section class="stack"><h3>1. 绑定 GitHub</h3><p class="sub">在 GitHub 登录后，保持预填内容不变，点击 Submit new issue。系统只认实际申请人，自动发送普通成员邀请。</p><div class="actions">${ext(registrationIssue,'使用 GitHub 注册')}</div>
  <h3>2. 接受组织邀请</h3><p class="sub">等待自动化处理，接受邀请后系统将同步成员身份。无需创建新的 GitHub 账号。</p><div class="actions">${ext(inviteAccept,'接受组织邀请')}${ext(registrationStatus,'查询我的注册申请')}</div>
  <h3>3. 登录 Orbit OJ</h3><p class="sub">看到注册完成回执后，创建本人细粒度 Token。名称 Orbit-OJ、指定仓库及最小权限的申请由机器人定期审核。令牌不会被上传到注册申请或我们的仓库。</p><div class="actions">${btn('login','已注册，去登录','user','primary')}</div></section>`)
}
const deviceMailboxStorageKey=orbitCleanMode?'orbit.device.oauth.live.mail.v1':orbitReadPreview?'orbit.device.preview.mail.v1':'orbit.device.mail.v1'
const previewMailboxLabel=orbitCleanMode?'orbit-oj-mail-live-v1':'orbit-oj-mail-preview-v1'
const mailboxBackupKey=orbitCleanMode?'mailkey.oauth.live.v1':orbitReadPreview?'mailkey.preview.v1':'mailkey'
const previewMailboxNote=orbitCleanMode?'这是新版信箱，与旧版和联调信箱分别保存。请使用新版生成的密钥备份。':'这是独立的联调信箱，不连接正式信箱。请使用测试消息，不要导入正式私钥。'
const showMailNav=()=>orbitCleanMode?!!me:mailUiAvailable()
const legacyMailReadOnly=()=>managedMailAvailable()||orbitManagedMailDisabled()
const canUseLegacyMailUi=()=>!legacyMailReadOnly()||page==='mail'&&!managedMailSelected()&&orbitActiveCaps?.mailPreview===true
const mailUiAvailable=()=>!orbitReadPreview||!!(me&&mailAccess&&orbitActiveCaps?.mailPreview===true)
function readMailboxBackup(){
  const item=local(mailboxBackupKey)
  return orbitReadPreview?(item?.purpose===previewMailboxLabel?item.bundle:null):item
}
function exportMailboxBackup(who,bundle){
  check(bundle,'没有可下载的信箱备份')
  download('Orbit-Mail-'+(orbitCleanMode?'New-':orbitReadPreview?'Preview-':'')+who+'.json',orbitReadPreview?{purpose:previewMailboxLabel,bundle}:bundle)
}
let deviceRememberKey=null
function forgetDeviceMailbox(){
  try{localStorage.removeItem(deviceMailboxStorageKey);return true}catch{return false}
}
let oauthMailboxUnlockRun=0,oauthMailboxRestoring=false,oauthMailboxLocked=null
const canRememberOAuthMailbox=()=>orbitCleanMode&&!!(globalThis.indexedDB&&globalThis.crypto?.subtle)
function cancelOAuthMailboxRestore(){
  oauthMailboxUnlockRun++;oauthMailboxRestoring=false
}
async function resumeOAuthMailbox(){
  if(!canRememberOAuthMailbox()||!mailUiAvailable()||!mail.keys[me.id]||secret||oauthMailboxRestoring||oauthMailboxLocked===me.id)return
  const started=session,who=me.id,pub=mail.keys[who],run=++oauthMailboxUnlockRun
  const same=()=>oauthMailboxUnlockRun===run&&session===started&&me?.id===who&&mailUiAvailable()&&mail.keys[who]===pub
  oauthMailboxRestoring=true
  try{
    const row=await localOAuthMailbox('read',who)
    if(!same()||row?.v!==1||row.pub!==pub||row.key?.extractable!==false||row.key?.algorithm?.name!=='AES-GCM'||row.key.algorithm.length!==256)return
    const key=await restoreMailboxOnDevice(row.envelope,who,pub,row.key)
    if(same()&&!secret)secret=key
  }catch{/* Original password-encrypted backup remains the recovery path. */}
  finally{
    if(oauthMailboxUnlockRun===run){oauthMailboxRestoring=false;if(same()&&page==='mail')mailPage()}
  }
}
async function resumeRememberedMailbox(){
  if(orbitCleanMode)return resumeOAuthMailbox()
  if(!deviceRememberKey||!mailAccess||!me||!mail.keys[me.id])return
  const started=session,who=me.id,rememberKey=deviceRememberKey,pub=mail.keys[who]
  try{
    const envelope=localStorage.getItem(deviceMailboxStorageKey)
    if(!envelope)return
    const key=await restoreMailboxOnDevice(envelope,who,pub,rememberKey)
    if(session===started&&me?.id===who&&deviceRememberKey===rememberKey&&mailAccess&&mail.keys[who]===pub&&localStorage.getItem(deviceMailboxStorageKey)===envelope){
      secret=key
      if(page==='mail')mailPage()
    }
  }catch{/* Use the existing mailbox passphrase flow if this cache is lost or invalid. */}
}
function savedDeviceCredential(){
  try{return localStorage.getItem(deviceCredentialKey)}catch{return null}
}
function forgetLegacyCredential(){
  try{localStorage.removeItem(deviceCredentialKey);return true}catch{return false}
}
async function forgetDeviceCredential(){
  const mailRemoved=forgetDeviceMailbox(),legacyRemoved=forgetLegacyCredential()
  try{await localAutomaticCredential('delete');return mailRemoved&&legacyRemoved}catch{return false}
}
// Build-only opt-in: the legacy Pages artifact never calls an OAuth endpoint.
const orbitV2Reader=orbitReadPreview&&location.protocol==='https:'?createOrbitV2Reader({enabled:true,pageUrl:location.href}):null
let orbitV2Restoring=false,orbitIdentityUnavailable=false,orbitActiveCaps=null,orbitCatalogPhase='',orbitMailboxPhase='idle',liveMailRequest=null
let orbitRecordsPhase='idle',liveRecordsRequest=null
const orbitRecordsViews=new Set(['home','logs','forum','admin','contest','user'])
function orbitRecordsProgress(){
  if(!orbitCleanMode||!me||!orbitRecordsViews.has(page))return ''
  const note=orbitRecordsPhase==='loading'?'小组数据正在后台加载，其他功能可以先用。':
    orbitRecordsPhase==='error'?'暂时无法读取小组数据，已保留当前内容。 '+btn('retryLiveRecords','重试小组数据','sync'):''
  return note?'<p class="note space" role="status">'+note+'</p>':''
}
async function loadLiveRecords(){
  if(!orbitCleanMode||!me||liveRecordsRequest)return
  const serial=session,who=me.id,ticket={},previous=records
  const active=()=>session===serial&&me?.id===who&&liveRecordsRequest===ticket
  liveRecordsRequest=ticket
  orbitRecordsPhase='loading'
  const notice=$('#orbit-record-status')
  if(notice)notice.innerHTML=orbitRecordsProgress()
  try{
    const next=await orbitV2Reader.records()
    if(!active()||records!==previous)return
    records=next
    me={...me,links:linksFor(me,records)}
    orbitRecordsPhase='ready'
    if(orbitActiveCaps?.atResults||orbitActiveCaps?.cfPracticeImport)queueMicrotask(maybeSyncReturnedAtCoder)
  }catch(e){
    if(!active()||records!==previous)return
    if(e.status===401){logout();return}
    orbitRecordsPhase='error'
  }finally{
    if(active()){
      liveRecordsRequest=null
      if(orbitRecordsPhase==='loading')orbitRecordsPhase='ready'
      if(!modal.open&&orbitRecordsViews.has(page))render()
    }
  }
}
async function startLiveWorkspace(profile,active){
  // Records and mailbox never wait on each other or on a second profile check.
  void loadLiveRecords()
  let caps=profile.capabilities
  if(!caps)try{
    // Compatibility for a previously deployed worker during a gradual update.
    caps=await orbitV2Reader.capabilities(profile.me)
    if(!active())return
    orbitActiveCaps=caps
    if(!modal.open)render()
    if(caps.atResults||caps.cfPracticeImport)queueMicrotask(maybeSyncReturnedAtCoder)
  }catch(e){
    if(!active())return
    if(e.status===401){logout();return}
    orbitMailboxPhase='error'
    if(!modal.open)render()
    return
  }
  if(active()&&caps.memberProfiles)void syncOwnMemberProfile()
  if(active()&&!caps.managedMail&&(caps.permissions?.managedMail!==false||caps.mailPreview===true))void loadLiveMailbox(caps)
}
function orbitCatalogProgress(){
  if(partialPublicBank()&&hasPublicStarter()){
    const note=publicCatalogStatus==='failed'?'完整公开题库暂未加载，已载入题目仍可搜索和练习。 '+btn('reloadPublic','重试加载完整题库','sync'):
      orbitNetworkLite()&&publicCatalogStatus==='idle'?'已开启弱网加速，进题库时才加载完整索引。 '+btn('reloadPublic','立即加载','sync')+btn('networkNormal','关闭加速'):
      '完整公开题库正在后台加载。'
    return '<p class="note space" role="status">快速题库已就绪（部分题目）。 '+note+'</p>'
  }
  if(orbitCleanMode&&publicCatalogStatus==='loading'&&!sharedCatalog)return '<p class="note space" role="status">正在加载公开题目索引，其他功能可以先用。</p>'
  if(!orbitV2Reader||!me||!orbitCatalogPhase)return orbitCleanMode&&orbitNetworkLite()?'<p class="note space">弱网加速已开启。 '+btn('networkNormal','关闭加速')+'</p>':''
  return '<p class="note space" role="status">'+(orbitCatalogPhase==='loading'?'正在加载完整题库，其他功能可以先用。':'完整题库暂未加载。 '+btn('reloadOrbitBank','重试加载','sync'))+'</p>'
}
function renderLiveMailboxState(){
  if(modal.open)return
  if(page==='mail')mailPage()
  const control=$('.top .topmail'),badge=control?.querySelector('b'),unread=managedMailAvailable()?0:countUnread()
  if(!unread)badge?.remove()
  else if(badge)badge.textContent=String(unread)
  else if(control){const added=document.createElement('b');added.textContent=String(unread);control.append(added)}
}
async function loadLiveMailbox(knownCaps=null){
  if(!orbitCleanMode||!me||liveMailRequest)return
  const serial=session,who=me.id,request={},active=()=>session===serial&&me?.id===who&&liveMailRequest===request
  liveMailRequest=request
  orbitMailboxPhase='loading'
  if(page==='mail')mailPage()
  try{
    const caps=knownCaps??await orbitV2Reader.capabilities(me)
    if(!active())return
    if(!caps.mailPreview){orbitMailboxPhase='denied';return}
    const inbox=await orbitV2Reader.mailIndex(who)
    if(!active())return
    orbitActiveCaps={...orbitActiveCaps,mailPreview:true}
    mail=inbox;mailAccess=true;orbitMailboxPhase='ready';void resumeOAuthMailbox()
  }catch(e){
    if(!active())return
    if(e.status===401){logout();return}
    if(e.status===403||e.status===404){orbitMailboxPhase='denied';revokeOrbitPreviewMail()}
    else orbitMailboxPhase='error'
  }finally{if(active()){liveMailRequest=null;renderLiveMailboxState()}}
}
async function loadOrbitCatalog(){
  if(!orbitV2Reader||!me||orbitCatalogPhase==='loading')return
  const serial=session,who=me.id,prior=sharedCatalog
  const active=()=>session===serial&&me?.id===who
  orbitCatalogPhase='loading';render()
  try{
    const bank=await orbitV2Reader.loadCatalog(prior)
    if(!active())return
    if(sharedCatalog===prior){sharedCatalog=bank;assemble()}
    orbitCatalogPhase='';render()
  }catch(error){
    if(!active())return
    if(error.status===401){logout();return}
    orbitCatalogPhase=sharedCatalog?'':'failed';render()
  }
}
async function restoreOrbitV2(){
  if(!orbitV2Reader||orbitV2Restoring||me||modal.open)return
  const serial=session,waiting=()=>session===serial&&!modal.open&&!me
  orbitV2Restoring=true;orbitIdentityUnavailable=false
  if(orbitCleanMode)render()
  try{
    const profile=await orbitV2Reader.profile()
    if(!waiting()||!await loadSession({...profile,bank:sharedCatalog,records:empty('Submissions'),mail:empty('Mail'),mailAccess:false},'',waiting))return
    const active=()=>session===serial&&me?.id===profile.me.id
    if(!active())return
    if(orbitCleanMode){
      void startLiveWorkspace(profile,active)
      if(!hasPublicStarter()||page==='bank'||page==='saved'){
        void restorePublicCatalog().then(ok=>{if(!ok&&active()&&!hasPublicStarter())void loadOrbitCatalog()})
      }
      return
    }
    const enteredRecords=records,workspace=orbitV2Reader.loadWorkspace(sharedCatalog,profile)
    void loadOrbitCatalog()
    try{
      const data=await workspace
      if(!active()||records!==enteredRecords)return
      // Only decorate the identity that just rendered. Keep an already-loaded catalog.
      if(!await loadSession({...data,bank:sharedCatalog},'',active)||!active())return
      if(data.capabilities.mailPreview===true){
        const inbox=await orbitV2Reader.loadWorkspaceMail(data)
        if(inbox&&active()&&!mailAccess&&orbitActiveCaps?.mailPreview===true){mail=inbox;mailAccess=true;void resumeOAuthMailbox();render()}
      }
    }catch(error){
      if(!active())return
      if(error.status===401){logout();return}
      toast('已登录，部分小组数据暂未加载。可稍后点「同步数据」重试。')
    }
  }catch(error){
    if(waiting()&&error.status!==401){if(orbitCleanMode)orbitIdentityUnavailable=true;else toast(friendly(error))}
  }finally{orbitV2Restoring=false;if(orbitCleanMode&&waiting())render()}
}
function orbitV2Login(){
  if(!orbitV2Reader){dialog('新版登录试用','<p>需要在配置了新版登录的 HTTPS 站点打开此预览。</p>');return}
  if(orbitCleanMode){
    dialog('登录 Orbit OJ',`<p>需要联网确认 GitHub 身份。新用户可以申请加入，或使用有效的邀请码直接注册，不用创建 Token。</p><div class="actions"><a class="btn primary" href="/">打开登录 / 注册</a></div>`)
    return
  }
  dialog('新版 Orbit OJ 登录预览',`<p>使用 GitHub 身份验证，不需要组织邀请或个人令牌。当前只读，可查看已授权题库、评测记录和讨论。</p><div class="actions"><a class="btn primary" href="${h(orbitV2Reader.authStart)}">继续使用 GitHub</a></div>`)
}
let autoLoginRun=0,autoLoginPending=null
async function restoreAutomaticLogin(){
  if(orbitReadPreview)return restoreOrbitV2()
  if(!globalThis.crypto?.subtle||!globalThis.indexedDB||!navigator.onLine||me||modal.open||autoLoginPending===autoLoginRun)return
  const serial=++autoLoginRun,currentSession=session
  autoLoginPending=serial
  const active=()=>serial===autoLoginRun&&currentSession===session&&!modal.open
  let stored
  try{
    stored=await localAutomaticCredential()
    if(!stored||!active())return
    toast('正在恢复登录…')
    const credential=await readAutomaticCredential(stored)
    if(!active())return
    const view=await signIn(credential)
    if(!active()||!await loadSession(view,credential,active))return
    deviceRememberKey=stored.key
    await resumeRememberedMailbox()
    if(active()&&me)startSync()
  }catch(e){
    if(!active()||!stored)return
    if(e.status===401){
      await forgetDeviceCredential()
      if(active())toast('已保存的 GitHub Token 已失效，请重新登录')
    }else if(active())toast(e?.loginAccess?friendly(e):'暂时无法自动登录，可稍后重试或手动登录')
  }finally{
    if(autoLoginPending===serial){
      autoLoginPending=null
      if(active()&&me&&page==='mail')mailPage()
    }
  }
}
function openHostedLogin(){
  dialog('登录 Orbit OJ',`<p>新版会先打开独立的 Orbit OJ 账号页，再由你选择登录方式。首次使用 GitHub 登录可能会提交成员申请，请留意页面提示。</p>
    <div class="actions"><a class="btn primary" href="${orbitHostedLogin}">前往新版登录 / 注册</a>${btn('loginLegacy','旧版 Token 登录')}</div>
    <p class="sub">旧评测与旧信件：请在本页使用原有的旧版登录方式，再打开侧栏「评测记录」或「站内信」。具体历史以实际登录后可见内容为准。</p>`)
}
function login(useToken=false,legacyFlow=false){
  if(orbitReadPreview){orbitV2Login();return}
  if(orbitHostedFrontDoor&&!useToken&&!legacyFlow){openHostedLogin();return}
  if(!useToken&&autoLoginPending===autoLoginRun){toast('正在恢复登录，请稍候');return}
  autoLoginRun++
  const saved=savedDeviceCredential()
  let form
  const pendingForm=()=>modal.open&&modal.contains(form)
  const finish=async(cred,onSuccess)=>{
    if(!pendingForm())return
    const view=await signIn(cred)
    if(!pendingForm()||!await loadSession(view,cred,pendingForm))return
    const s=session, note=await onSuccess?.()
    if(s!==session||!me)return
    toast('已连接小组 · '+me.login+(note?' · '+note:''))
    startSync()
  }
  if(saved&&!useToken){
    dialog('迁移旧版登录',`<p>旧版 Token 已用原口令加密。输入一次旧口令即可迁移，之后刷新会自动登录；也可改用 GitHub Token。</p>
      <label>旧版解锁口令<input type="password" name="vaultPass" autocomplete="current-password" maxlength="256" required></label>
      <div class="actions">${btn('loginToken','改用 GitHub Token')}${btn('forgetDeviceCredential','忘记此设备')}</div>`,
    async data=>{
      const {credential,key}=await openDeviceCredential(saved,data.get('vaultPass'))
      if(savedDeviceCredential()!==saved)throw new Error('旧凭证已被更新或删除，请重新打开登录。')
      const record=await makeAutomaticCredential(credential,key)
      await finish(credential,async()=>{
        try{await localAutomaticCredential('write',record)}catch{return '浏览器无法保存，仅本次登录'}
        forgetLegacyCredential()
        deviceRememberKey=key
        await resumeRememberedMailbox()
        return '已迁移，下次自动登录'
      })
    },'解锁并迁移')
    form=modal.querySelector('form')
    return
  }
  const available=!!globalThis.crypto?.subtle&&!!globalThis.indexedDB
  dialog('登录 Orbit OJ',`<div class="bar wrap"><span class="sub">还没有 Orbit-OJ 账号？</span>${orbitHostedFrontDoor?btn('registerLegacy','旧版注册','plus','primary'):btn('register','注册新账号','plus','primary')}</div><p>使用本人 GitHub 账号创建的细粒度访问令牌。</p><div class="note">资源所有者选择 Orbit-Oj，令牌名称 Orbit-OJ，期限 90 天以内，仅选择 Users、Database、Submissions、Mail（若信箱尚未授权则先选前三个）。授权 Contents 只读、Issues 读写，不添加组织权限。等待审核通知后登录。只在可信版本中输入，不要把令牌发给别人。</div><div class="actions">${ext(personalTokenUrl,'GitHub 创建个人令牌')}${ext(registrationStatus,'检查注册状态')}${saved?btn('loginUnlock','返回旧版迁移'):''}</div><label>本次会话的 GitHub Token<input type="password" name="token" autocomplete="off" placeholder="github_pat_…" required></label>
    ${available?'<label class="flex"><input type="checkbox" name="remember" checked>记住此设备，刷新后自动登录</label><small>凭证和解密密钥都留在这个浏览器。本机无需口令，请不要在公共设备勾选。</small>':''}`,
  async data=>{
    const temp=data.get('token').trim()
    check(isOrbitCredential(temp),'请使用仅授权指定仓库的细粒度令牌')
    const remember=data.has('remember')
    await finish(temp,async()=>{
      deviceRememberKey=null
      if(!remember)return await forgetDeviceCredential()?'':'未能清除旧的本机凭证'
      const current=session,who=me.id
      const stillCurrent=()=>session===current&&me?.id===who&&pendingForm()
      try{
        // Reconnecting with the same verified token keeps its existing Mail wrapping key.
        let prior,reusable=false
        try{
          prior=await localAutomaticCredential()
          reusable=!!prior&&await readAutomaticCredential(prior)===temp
        }catch{/* Invalid data is never reused. */}
        if(!stillCurrent())return
        const record=reusable?prior:await makeAutomaticCredential(temp)
        if(!stillCurrent())return
        if(!reusable){
          await localAutomaticCredential('write',record)
          if(!stillCurrent())return
          forgetDeviceMailbox()
        }
        forgetLegacyCredential()
        deviceRememberKey=record.key
        await resumeRememberedMailbox()
        return '已记住此设备'
      }catch{return '浏览器无法保存，仅本次登录'}
    })
  },'验证成员身份')
  form=modal.querySelector('form')
}
function confirmForgetDeviceCredential(){
  dialog('忘记此设备',`<p>删除此浏览器加密保存的登录凭证和信箱解锁缓存。不会撤销 GitHub Token，也不会清除信箱加密备份、草稿或收藏。</p>`,
    async()=>{check(await forgetDeviceCredential(),'无法删除本机凭证，请清除该站点的浏览器数据');login(true);return false},'删除本机凭证')
}
function roleRequest(target){
  check(!orbitReadPreview,'新版登录预览目前只读，暂不能修改成员角色。')
  check(me?.role==='owner','仅服主可管理管理员')
  const selected=member(roster,target)
  check(selected.role!=='owner','不能修改服主角色')
  const next=selected.role==='admin'?'member':'admin'
  const url='https://github.com/Orbit-Oj/Website/issues/new?'+new URLSearchParams({title:'[Orbit] role v1',body:'orbit.role.v1:'+selected.id+':'+next}).toString()
  dialog('确认成员权限',`<p>将 ${h(selected.login)} 的站内角色调整为 ${h(roleName[next])}。</p><p class="note">在 GitHub 提交预填的角色变更申请，系统只接受服主 ID 的申请。申请是公开的，不包含密码或令牌。管理员不会获得 GitHub 写仓库或组织所有者权限。</p><div class="actions">${ext(url,'提交角色变更')}</div><small>回执显示同步成功后，刷新成员数据。</small>`)
}

async function loadSession(v,cred,stillValid=()=>modal.open){
  if(v.capabilities?.permissions?.basicAccess===false){if(me)logout();return false}
  const changed=me?.id!==v.me.id
  const before=session
  const saved=changed?await packHeaders(v.me.id):localHeaders
  if(before!==session||changed&&!stillValid())return
  if(orbitReadPreview&&(changed||!v.mailAccess||mail.keys[me.id]!==v.mail.keys[me.id])){
    cancelOAuthMailboxRestore();secret=null;thread='';localPage=1;orbitMailReadRun++
  }
  localHeaders=saved
  token=cred;roster=v.roster;mail=v.mail;records=v.records;mailAccess=v.mailAccess;orbitActiveCaps=v.capabilities??null
  me={...v.me,links:linksFor(v.me,records)}
  if(changed){resetMemberProfiles();resetManagedMail();resetMemberPermissionsUi();resetTicketsUi();orbitV2Reader?.resetLazyCatalog();if(orbitCleanMode){liveMailRequest=null;liveRecordsRequest=null;orbitMailboxPhase='idle';orbitRecordsPhase='idle'}setPrefs();currentList=contestId=currentTopic='';taskReturn='bank'}
  if(!canManageMemberPermissions())resetMemberPermissionsUi()
  if(v.bank!==sharedCatalog){sharedCatalog=v.bank;assemble()}
  else if(changed){
    const imported=local('pack',[])
    if(!orbitCleanMode||bankHasLocalLayers||localHeaders.length||(Array.isArray(imported)&&imported.length))assemble()
    else readProgress()
  }
  if(!managedMailAvailable())resetManagedMail()
  void resumeOAuthMailbox()
  render()
  if(orbitReadPreview&&(v.capabilities?.atResults||v.capabilities?.cfPracticeImport))queueMicrotask(maybeSyncReturnedAtCoder)
  if(changed)rememberRoute(true)
  if(memberProfilesAvailable())void syncOwnMemberProfile()
  return true
}
function logout(){
  resetMemberProfiles();resetManagedMail();resetMemberPermissionsUi();resetTicketsUi()
  cancelOAuthMailboxRestore();oauthMailboxLocked=null
  session++;autoLoginRun++;orbitMailReadRun++;secret=null;deviceRememberKey=null;token='';me=null;mailAccess=false;mail=empty('Mail');records=empty('Submissions');roster={members:[]}
  orbitV2Reader?.resetLazyCatalog();liveRefresh=null;liveMailRequest=null;liveRecordsRequest=null;orbitMailboxPhase='idle';orbitRecordsPhase='idle';orbitActiveCaps=null;orbitCatalogPhase='';pending.clear();modal.close();dockToast();modal.innerHTML='';sharedCatalog=null;localHeaders=[];assemble();restorePacks();active='';part='';thread='';statusLine='';statusFailed=false
  currentList=currentTopic=contestId='';tabForum='全部';profileTab='overview';taskReturn='bank'
  setPrefs();matchClear();page='home';localPage=1;rememberRoute(true);render();window.scrollTo(0,0)
}
let liveRefresh=null
function liveRefreshIcon(){
  return liveRefresh
    ?'<button class="icon" type="button" disabled title="正在同步小组数据" aria-label="正在同步小组数据" aria-busy="true">'+ico('sync')+'</button>'
    :icon('refresh','同步数据','sync')
}
async function refreshLive(){
  if(!me||liveRefresh)return
  if(page==='mail'&&managedMailSelected())return refreshSelectedManagedMail()
  if(page==='tickets'&&orbitCleanMode)return ticketBoardMode==='public'?refreshPublicTickets():refreshTickets()
  const serial=session,who=me.id,ticket={},current=()=>session===serial&&me?.id===who&&liveRefresh===ticket
  liveRefresh=ticket
  const syncIcon=$('.top [data-a="refresh"]')
  if(syncIcon){syncIcon.disabled=true;syncIcon.setAttribute('aria-busy','true');syncIcon.title='正在同步小组数据'}
  const mailOnly=page==='mail'
  toast(mailOnly?'正在刷新信箱…':'正在同步小组数据…')
  try{
    if(mailOnly){
      if(mailAccess){
        const next=await orbitV2Reader.mailIndex(who)
        if(current()){mail=next;await resumeOAuthMailbox();if(page==='mail')mailPage()}
      }else await loadLiveMailbox()
    }else{
      const data=await orbitV2Reader.loadWorkspace(sharedCatalog)
      if(!current())return
      if(data.me.id!==who){logout();return}
      const keepMail=data.capabilities.mailPreview===true&&mailAccess
      orbitRecordsPhase='ready'
      await loadSession({...data,mail:keepMail?mail:data.mail,mailAccess:keepMail},'',current)
    }
    if(current()&&(!mailOnly||mailAccess))toast(mailOnly?'信箱已刷新':'小组数据已同步')
  }catch(e){
    if(!current())return
    if(e.status===401||(!mailOnly&&e.status===403)){logout();return}
    if(mailOnly&&e.status===403){revokeOrbitPreviewMail();orbitMailboxPhase='denied';if(page==='mail')mailPage();return}
    toast(mailOnly?'信箱暂未同步，可稍后重试。':'小组数据暂未同步，保留当前内容，可稍后重试。')
  }finally{
    if(current()){liveRefresh=null;const b=$('.top [aria-busy="true"]');if(b){b.outerHTML=liveRefreshIcon()}}
  }
}
async function refresh(){
  if(orbitCleanMode&&me)return refreshLive()
  if(!me)return login()
  const checkSession=session
  try{
    const v=orbitV2Reader?await orbitV2Reader.load(sharedCatalog,{skipCatalog:orbitCleanMode&&!!publicCatalog}):await signIn(token,sharedCatalog)
    if(checkSession!==session)return
    let completed
    for(const [id,item] of pending){
      const receipt=v.mail.done[id]||v.records.done[id]
      if(receipt){pending.delete(id);if(item.op!=='read')completed=receipt.summary}
    }
    if(completed)setRequestStatus(completed,false,false)
    await loadSession(v,token)
    if(orbitCleanMode&&!mailAccess)void loadLiveMailbox(v.capabilities)
    if(!secret)await resumeRememberedMailbox()
    if(checkSession===session&&me)toast(completed||'小组记录和信箱已刷新')
  }catch(e){if([401,403,404].includes(e.status)||e.message.includes('撤销'))logout();throw e}
}
async function sendOrbitV2Submission(scope,req){
  check(scope==='Submissions'&&orbitV2CanSubmit()&&(!orbitDiscussionOperations.has(req.op)||orbitDiscussionAllowed()&&(req.op!=='lockTopic'||elevated(me))),'新版登录预览尚未开放此操作。')
  const s=session,who=me.id,name=requestOperation(req),active=()=>session===s&&me?.id===who
  setRequestStatus(name+'执行中…')
  let summary
  try{summary=await orbitV2Reader.submit(req)}catch(e){
    if(!active())return
    if(e.status===401||e.status===403){orbitActiveCaps=null;render()}
    if(!e.status||e.status>=500){
      const message=name+'执行结果尚未确认，请先刷新核对，不要重复提交。'
      setRequestStatus(message,false,false)
      throw Error(message)
    }
    const message=requestFailure(name)
    setRequestStatus(message,true,false)
    throw Object.assign(new Error(message),{requestFailure:true})
  }
  if(!active())return
  // The staged service returns a successful receipt only after an atomic write.
  // Refresh from that same staged snapshot, not an Issue or a legacy GitHub API.
  let note=''
  try{
    const view=await orbitV2Reader.load(sharedCatalog,{skipCatalog:orbitCleanMode&&!!publicCatalog})
    if(!active())return
    check(view.me.id===who,'新版登录账号已切换，请刷新')
    await loadSession(view,'',active)
  }catch{if(active())note='；页面暂未刷新，请稍后刷新核对。'}
  if(active())setRequestStatus(summary+note)
}
let orbitMailReadRun=0
function revokeOrbitPreviewMail(){
  cancelOAuthMailboxRestore()
  orbitMailReadRun++;mailAccess=false;secret=null;thread='';localPage=1;mail=empty('Mail')
  if(orbitCleanMode)renderLiveMailboxState()
  else render()
}
async function sendOrbitV2Mail(req){
  check(orbitV2Reader&&mailUiAvailable(),'联调信箱尚未授权')
  const s=session,who=me.id,name=requestOperation(req),active=()=>session===s&&me?.id===who&&mailUiAvailable()
  if(req.op!=='read')setRequestStatus(name+'执行中…')
  let summary
  try{summary=await orbitV2Reader.mailWrite(req)}catch(e){
    if(!active())return
    if(e.status===401){logout();throw e}
    if(!e.status||e.status>=500){
      const message=name+'执行结果尚未确认，请先刷新核对，不要重复提交。'
      setRequestStatus(message,false,false)
      throw Error(message)
    }
    const message=e.status===429?friendly(e):requestFailure(name)
    if(req.op!=='read')setRequestStatus(message,true,false)
    throw Object.assign(new Error(message),{requestFailure:true})
  }
  if(!active())return
  let note=''
  const readAttempt=++orbitMailReadRun
  try{
    const next=await orbitV2Reader.mailIndex(who)
    if(active()&&readAttempt===orbitMailReadRun)mail=next
  }catch(e){
    if(active()&&readAttempt===orbitMailReadRun){
      if(e.status===401)logout()
      else if(e.status===403||e.status===404)revokeOrbitPreviewMail()
      else note='；页面暂未刷新，请稍后刷新核对。'
    }
  }
  if(active()&&req.op!=='read')setRequestStatus(summary+note)
}
async function sendRequest(scope,req){
  if(orbitReadPreview)return scope==='Mail'?sendOrbitV2Mail(req):sendOrbitV2Submission(scope,req)
  check(me&&token,'请先登录')
  check(scope!=='Mail'||mailAccess,'信箱尚未授权')
  const s=session,name=requestOperation(req)
  if(req.op!=='read')setRequestStatus(name+'执行中…')
  let ticket,uncertain
  try{ticket=await enqueue(token,scope,req)}catch(e){
    if(s!==session)return
    if(e?.status>=400&&e.status<500&&e.status!==408){
      const message=requestFailure(name)
      setRequestStatus(message,true,false)
      throw Object.assign(new Error(message),{requestFailure:true})
    }
    uncertain=name+'执行结果尚未确认，请刷新核对，不要重复提交。'
  }
  if(s!==session)return
  pending.set(req.id,{scope,ticket,name,op:req.op,bindingTicket:req.op==='review'?req.p.ticket:null})
  function acceptReceipt(latest){
    const receipt=latest.done[req.id]
    if(!receipt)return false
    pending.delete(req.id)
    if(scope==='Mail'){
      if(Object.keys(latest.done).length>=Object.keys(mail.done).length)mail=latest
    }else if(Object.keys(latest.done).length>=Object.keys(records.done).length)records=latest
    if(scope==='Submissions')me.links=linksFor(member(roster,me.id),records)
    if(req.op!=='read')setRequestStatus(receipt.summary,false,false)
    if(!modal.open&&!document.body.classList.contains('drawer-open')&&['logs','user','mail','home','contest','forum'].includes(page)
      &&!$('#letterText')?.value&&!$('#settings')&&!$('#postText')?.value&&!$('#topicSearch')?.value&&!$('#findRecord')?.value&&!$('#recOJ')?.value&&!$('#recResult')?.value&&!$('#recUser')?.value)render()
    if(req.op!=='read')toast(receipt.summary)
    return true
  }
  async function poll(i){
    if(session!==s||!pending.has(req.id))return
    try{
      const latest=await content(token,scope,'data/state.json')
      if(session!==s||acceptReceipt(latest))return
      if(ticket!=null&&i>=2){
        const issue=await api(token,'/repos/Orbit-Oj/'+scope+'/issues/'+ticket)
        if(session!==s)return
        if(issue.state==='closed'&&i>=3){
          const finalState=await content(token,scope,'data/state.json')
          if(session!==s||acceptReceipt(finalState))return
          pending.delete(req.id)
          setRequestStatus(requestFailure(name),true)
          if(page==='logs'&&!modal.open)logPage()
          return
        }
      }
    }catch(e){
      if(e.status===401){
        if(session===s){logout();setRequestStatus(name+'执行结果尚未确认，请重新登录后刷新核对。')}
        return
      }
    }
    if(i<11)setTimeout(()=>poll(i+1),Math.min(15000,4000+2000*i))
    else if(session===s)setRequestStatus(name+'执行结果尚未确认，可稍后手动刷新。')
  }
  setTimeout(()=>poll(0),4500)
  if(uncertain){setRequestStatus(uncertain,false,false);throw new Error(uncertain)}
}

async function startSync(){
  if(orbitReadPreview)return
  for(const oj of ['cf','at']){
    if(!me?.links?.[oj])continue
    const slot=oj+':'+me.links[oj].toLowerCase()
    const prev=records.sync[slot]
    if(prev&&Date.now()-Date.parse(prev.at)<300000)continue
    try{await sendRequest('Submissions',request('sync',{oj,cursor:oj==='at'&&prev&&!prev.next?Math.max(0,Math.floor(Date.parse(prev.at)/1000)-86400):0}))}
    catch(e){toast(friendly(e),e?.requestFailure===true)}
  }
}
// Refresh an idle mailbox without destroying drafts or polling in hidden tabs.
setInterval(async()=>{
  if(!me||!mailAccess||page!=='mail'||document.hidden||modal.open||$('#letterText')?.value)return
  const sid=session,attempt=orbitReadPreview?++orbitMailReadRun:null
  try{
    const latest=orbitV2Reader?await orbitV2Reader.mailIndex(me.id):await content(token,'Mail','data/state.json')
    if(sid!==session||orbitReadPreview&&attempt!==orbitMailReadRun||page!=='mail'||modal.open||$('#letterText')?.value)return
    if(orbitReadPreview?JSON.stringify(latest)!==JSON.stringify(mail):Object.keys(latest.done).length>Object.keys(mail.done).length){mail=latest;render()}
  }catch(e){
    if(sid===session&&(!orbitReadPreview||attempt===orbitMailReadRun)&&[401,403,404].includes(e.status)){
      if(orbitReadPreview&&e.status!==401)revokeOrbitPreviewMail()
      else logout()
    }
  }
},45000)
const template='#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n    ios::sync_with_stdio(false);\n    cin.tie(nullptr);\n    \n    return 0;\n}\n'
let ideLayoutTask=null,idePanelOpen=false
function setIdePanel(open){
  const split=$('.task-split'),editor=$('#taskIdePanel'),openButton=$('[data-a="openIde"]')
  if(!split||!editor||!openButton)return
  idePanelOpen=open
  split.classList.toggle('ide-open',open)
  editor.hidden=!open
  openButton.setAttribute('aria-expanded',String(open))
  openButton.textContent=open?'跳到 IDE':'打开 IDE'
  if(open){
    $('#code').focus({preventScroll:true})
    if(matchMedia('(max-width:1050px)').matches)editor.scrollIntoView({block:'start'})
  }else{
    openButton.focus({preventScroll:true})
    openButton.scrollIntoView({block:'nearest'})
  }
}
const editorTheme=()=>local('editorTheme','dark')==='light'?'light':'dark'
const editorThemeAction=mode=>mode==='light'?'切换编辑器深色背景':'切换编辑器浅色背景'
function toggleEditorTheme(){
  const editor=$('#taskIdePanel .editor'),control=$('[data-a="editorTheme"]')
  if(!editor||!control)return
  const next=editor.dataset.editorTheme==='light'?'dark':'light'
  if(!save('editorTheme',next))return
  editor.dataset.editorTheme=next
  control.setAttribute('aria-pressed',String(next==='light'))
  control.title=editorThemeAction(next)
  control.innerHTML=ico(next==='light'?'moon':'sun')
}
function taskPage(){
  const x=itemOf(active)
  if(!x){go('bank');return}
  if(ideLayoutTask!==active){ideLayoutTask=active;idePanelOpen=false}
  const retainedCode=$('#code')
  const draft=retainedCode&&retainedCode.dataset.task===active?retainedCode.value:local('draft.'+active,template)
  const editMode=editorTheme()
  const fav=local('fav.'+active)
  $('#view').innerHTML=`${timerInTask()}<div class="bar wrap"><button class="link flex" data-a="taskBack">${ico('back')} 返回${h(pages[taskReturn]?.[1]||'题库')}</button><div class="actions">${btn('addList','加入题单','list')}${btn('postTask','讨论','chat')}${icon('fav:'+active,'收藏','star','star '+(fav?'on':''))}${btn('mark',local('done.'+active)?'已完成 · 自记':'标记完成','ok')}</div></div>
  <div class="split space task-split${idePanelOpen?' ide-open':''}"><section class="panel story"><div class="actions">${problemChip(bankDifficultyLabel(x),problemDifficultyTone(x),'difficulty')} ${Number.isInteger(x.estimate)?pill('社区估分 '+x.estimate):''} ${filter.hide?'':x.tags.map(t=>pill(t)).join('')}</div>
  <h1 class="space problem-title"><span class="problem-title-id">${h(x.id)}</span> ${h(x.title)}</h1><div class="tabs">${['题面','题解'].map((t,i)=>`<button data-a="part:${i}" class="${part===String(i)?'chosen':''}">${t}</button>`).join('')}</div>
  <div id="body"></div></section>
  <div class="ide-launch"><button type="button" class="btn primary" data-a="openIde" aria-controls="taskIdePanel" aria-expanded="${idePanelOpen}">${idePanelOpen?'跳到 IDE':'打开 IDE'}</button></div>
  <section id="taskIdePanel" aria-label="C++17 本地 IDE" class="panel stack editor-panel"${idePanelOpen?'':' hidden'}><div class="bar wrap"><h3>${ico('code')}　C++17</h3><span class="sub" id="autosave">本机草稿</span><div class="actions">${icon('toStory','返回题面','up','mobile')}<button type="button" class="icon" data-a="editorTheme" aria-label="编辑器浅色背景" aria-pressed="${editMode==='light'}" title="${editorThemeAction(editMode)}">${ico(editMode==='light'?'moon':'sun')}</button>${icon('downloadCode','下载 .cpp 文件','dl')}${btn('closeIde','收起 IDE','','quiet')}</div></div>
  <div class="editor" data-editor-theme="${editMode}"><div class="gutter mono" aria-hidden="true"></div><textarea class="code" data-task="${h(active)}" wrap="off" aria-label="C++17 代码" spellcheck="false" autocorrect="off" autocapitalize="off" id="code">${h(draft)}</textarea></div>
  <div class="actions">${btn('copy','复制代码')}${originalJudgeHandoffLink(x)}${originalResultButtons(x)}${assistantAvailable(x)?btn('remote','本机助手提交','next'):''}${btn('archive','归档代码','dl','primary')}</div>
  <div id="assistantStatus">${assistantStatusMarkup(x)}</div>
  ${ideMarkup(x.id,x.detail)}
  <div class="note">归档与评测分开：只有主动归档时，代码才会向已获邀成员共享。${x.oj==='orbit'?'本题用于离线练习。':x.oj==='lg'?'洛谷请在原站提交；仅同步公开做题进度，不代表本次评测结果。':x.oj==='ybt'?'一本通请以原站评测结果为准，暂不支持自动同步单次判定。':'已绑定账号可同步原站公开评测记录。登录、验证码与提交确认均在原站完成。'}</div></section></div>`
  const area=$('#code')
  area.style.fontSize=prefs().font+'px';area.style.tabSize=prefs().indent
  const gutter=$('.gutter')
  gutter.style.fontSize=area.style.fontSize
  let lines=0
  function lineNumbers(){
    const n=area.value.split('\n').length
    if(n!==lines){
      gutter.textContent=Array.from({length:Math.min(n,100000)},(_,i)=>i+1).join('\n')
      lines=n
    }
    gutter.scrollTop=area.scrollTop
  }
  area.onscroll=()=>gutter.scrollTop=area.scrollTop
  lineNumbers()
  area.oninput=()=>{lineNumbers();save('recent',active);$('#autosave').textContent=save('draft.'+active,area.value)?'草稿已保存':'未能保存'}
  area.onkeydown=e=>{if(e.key==='Tab'){e.preventDefault();area.setRangeText(' '.repeat(prefs().indent),area.selectionStart,area.selectionEnd,'end');area.oninput()}}
  ideBind()
  problemContent(x,part)
}
function logPage(){
  const entries=[...Object.values(records.records),...localYbtRows().filter(x=>!Object.hasOwn(records.records,x.key)&&!Object.hasOwn(records.records,'ybt-'+me?.id+'-'+x.key.slice(4)))].sort((a,b)=>Date.parse(b.time)-Date.parse(a.time))
  $('#view').innerHTML=`<div class="bar wrap"><h1>评测记录</h1><div class="actions">${atResultButton()}${cfResultButton()}${ybtResultsButton()}${me&&elevated(me)?btn('import','导入用户记录','plus','primary'):''}${me?btn('refresh','刷新','sync'):''}</div></div>
  <div id="assistantStatus">${assistantStatusMarkup(null)}</div>
  <p class="sub space">${me?'代码向所有已注册成员开放。外站成绩与本地归档分开标注。':'登录后可查看组内代码和已同步的原站记录。'}</p>
  ${statusLine||pending.size?'<div class="note space">'+requestStatusMarkup()+'</div>':''}
  ${entries.length?`<div class="filters space recfilter">
    <label class="search">${ico('search')}<input type="search" aria-label="筛选评测记录" id="findRecord" placeholder="用户名、题号或语言"></label>
    <select id="recUser" aria-label="记录范围">${options([['','所有成员'],['self','只看自己']],'')}</select>
    <select id="recOJ" aria-label="评测平台">${options([['','全部平台'],...Object.entries(platName)],'')}</select>
    <select id="recResult" aria-label="判定结果">${options([['','全部判定'],...[...new Set(entries.map(x=>x.result))].sort().map(v=>[v,v])],'')}</select></div>`:''}
  <section class="table space" id="recordList"></section><div id="more" class="space"></div>`
  function list(){
    const part=($('#findRecord')?.value||'').trim().toLowerCase()
    const oj=$('#recOJ')?.value,result=$('#recResult')?.value,mine=$('#recUser')?.value
    const byNumber=part&&itemOf(part)?.id
    const filtered=entries.filter(x=>(!mine||x.origin==='ybt-local'||ownRecord(x))&&(!oj||oj===x.oj)&&(!result||result===x.result)&&
      (byNumber&&itemOf(x.task)?.id===byNumber||[x.task,x.language,x.handle,x.result,platName[x.oj]].join(' ').toLowerCase().includes(part)))
    $('#recordList').innerHTML=filtered.slice(0,40*localPage).map(x=>`<div class="item bar wrap"><div class="grow"><div class="actions">${pill(x.result,x.result==='AC'?'green':x.result==='已归档'?'blue':'amber')}${itemOf(x.task)?`<button class="link" data-a="task:${h(itemOf(x.task).id)}">${h(x.task)}</button>`:`<b>${h(x.task)}</b>`}<small>${h(x.handle)}　·　${h(x.language)}</small></div>
    <div class="sub tiny">${time(x.time)}　·　${platName[x.oj]}　·　${x.correctedBy?'管理修订':x.origin==='ybt-local'?'本人同步 · 仅本机 · 未核验':x.origin==='self-file'?'本人导入 · 未核验':x.origin==='file'?'文件导入':x.origin==='query'?'外站记录':x.origin==='ybt-session'?'外站记录 · 本机同步':'组内归档'} ${x.score!=null?('· '+h(x.score)+' 分'):''}</div>${x.note?'<p>'+h(x.note)+'</p>':''}${x.oj==='ybt'&&Array.isArray(x.points)&&x.points.length?'<details><summary>测试点详情（'+h(x.points.length)+'）</summary>'+x.points.map(p=>'<div class="tiny">测试点 '+h(p.index)+'：'+h(p.result)+(p.memoryKb===null?'':' · '+h(p.memoryKb)+' KB')+(p.timeMs===null?'':' · '+h(p.timeMs)+' MS')+'</div>').join('')+'</details>':''}</div>
    <div class="actions">${(x.source||(orbitCleanMode&&x.oj==='orbit'&&x.visibility==='group'&&isId(x.key?.slice(6))))?btn('code:'+x.key,'源码','code'):pill(({hidden:'源码未公开',origin:'仅原站查看',unknown:'源码暂不可查'})[x.visibility])}${x.url?ext(x.url,'原站'):x.oj==='ybt'&&/^YBT[1-9]\d*$/.test(x.task)?ext('https://ybt.ssoier.cn/problem_show.php?pid='+x.task.slice(3),'原题'):''}${elevated(me)&&x.origin!=='ybt-local'?icon('edit:'+x.key,'修订','edit'):''}</div></div>`).join('')||blank('logs',me?'暂无匹配记录':'登录后查看',me?'可以从题库归档代码，或同步已验证的 OJ 账号。':'这里会显示小组提交记录。',me?btn('nav:bank','回到题库'):btn('login','成员登录','lock','primary'))
    $('#more').innerHTML=filtered.length>localPage*40?btn('loadMore','更多记录'):''
  }
  list()
  for(const field of document.querySelectorAll('.recfilter input,.recfilter select'))field.oninput=()=>{localPage=1;list()}
  $('#more').onclick=e=>{if(e.target.closest('[data-a=loadMore]')){localPage++;list()}}
}
function importDialog(){
  check(elevated(me))
  dialog('导入指定用户的历史成绩',`<label>原站<select name="oj">${options([['cf','Codeforces'],['at','AtCoder Problems'],['lg','洛谷 · 文件导入'],['ybt','一本通 · 文件导入']])}</select></label>
  <label>原站用户名或 UID<input name="handle" required maxlength="32"></label><label>可选的成绩 JSON 文件<input type="file" name="file" accept=".json"></label><small>CF 和 AtCoder 可按用户名分批查询。洛谷、一本通请提供获准使用的成绩数组；一本通本人可使用已审核绑定进行公开记录云同步；文件不得包含源码、令牌或 Cookie。</small>
  <details><summary>JSON 示例</summary><pre>[{"rid":"123","task":"P1001","result":"AC","language":"C++17","time":"2026-01-02T03:04:05Z","visibility":"hidden"}]</pre><p>一本通示例（仅限已核验绑定账号）：</p><pre>[{"rid":"900000001","task":"1006","result":"AC","language":"G++14","time":"2026-12-18T19:50:11+08:00","score":100}]</pre></details>`,
  async data=>{
    const oj=data.get('oj'),handle=validHandle(oj,data.get('handle').trim())
    const file=data.get('file'),p={oj,handle}
    if(file?.size){
      check(file.size<42000,'文件过大，请分批导入')
      p.rows=JSON.parse(await file.text());check(Array.isArray(p.rows)&&p.rows.length<=500)
      p.rows.forEach(x=>normalize(oj,handle,x))
    }else check(!['lg','ybt'].includes(oj),'请添加'+platName[oj]+'历史记录 JSON')
    await sendRequest('Submissions',request('import',p));logPage()
  },'执行导入')
}

function mailboxSetup(){
  check(me&&mailAccess&&mailUiAvailable(),'信箱尚未授权')
  const pub=mail.keys[me.id],copy=readMailboxBackup(),oauthRemember=canRememberOAuthMailbox()
  dialog(pub?'解锁信箱':'开通信箱',`<p>${pub?'用本机加密备份或从其他设备导入的备份解锁。':'密钥在本机生成。请保存加密备份，忘记口令或丢失备份将无法恢复历史正文。'}</p>
    <div class="note">${orbitReadPreview?previewMailboxNote+' 仅会话成员可看到对应的消息元数据。':'参与人、时间和已读进度等元数据对可读私信库的成员可见。'} 正文只以密文上传。</div>
    <label>本机信箱口令（请勿使用 GitHub 密码）<input type="password" minlength="12" required autocomplete="off" name="pass" placeholder="至少 12 个字符"></label>
    ${pub||copy?'<label>导入本人的加密备份<input name="backup" type="file" accept=".json" '+(copy?'':'required')+'></label>':''}
    ${deviceRememberKey||oauthRemember?'<label class="flex"><input type="checkbox" name="rememberMail" checked>在此设备加密记住信箱</label><small>同一浏览器登录同一个账号后自动打开，不保存口令。公共设备请取消勾选。</small>':orbitReadPreview?'<small>联调密钥独立保存为加密备份，刷新后需用本地口令解锁。</small>':'<small>如需记住信箱，请先用「记住此设备」登录 Orbit OJ。</small>'}`,
    async d=>{
      const who=me.id,s=session,pw=d.get('pass'),f=d.get('backup'),activeDeviceKey=deviceRememberKey
      let bundle=copy
      if(f?.size){
        check(f.size<16000);const imported=JSON.parse(await f.text())
        if(orbitReadPreview)check(imported?.purpose===previewMailboxLabel&&imported.bundle,'请只导入此版本信箱生成的加密备份')
        bundle=orbitReadPreview?imported.bundle:imported
      }
      if(!bundle&&!pub)bundle=await makeMailbox(who,pw)
      const remember=d.has('rememberMail')
      let oauthKey
      if(oauthRemember&&remember){
        try{oauthKey=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt'])}catch{}
      }
      const cacheKey=oauthRemember?oauthKey:activeDeviceKey
      const cached=cacheKey&&remember?await rememberMailboxOnDevice(bundle,who,pw,pub,cacheKey):null
      const k=cached?.key??await unlock(bundle,who,pw,pub)
      check(session===s&&modal.open)
      if(!pub||f?.size)check(save(mailboxBackupKey,orbitReadPreview?{purpose:previewMailboxLabel,bundle}:bundle),'无法保存加密备份')
      if(!pub){exportMailboxBackup(who,bundle);await sendRequest('Mail',request('key',{pub:bundle.pub}))}
      if(session!==s||orbitReadPreview&&!mailUiAvailable())return
      if(oauthRemember&&me?.id===who){
        try{
          if(!remember)await localOAuthMailbox('delete',who)
          else if(oauthKey&&cached?.envelope&&mail.keys[who]===bundle.pub)await localOAuthMailbox('write',who,{v:1,pub:bundle.pub,key:oauthKey,envelope:cached.envelope})
          else toast('本次已解锁，未能记住此设备')
        }catch{toast(remember?'本次已解锁，浏览器无法记住此设备':'未能取消记住，请清除本站浏览器数据')}
      }else if(activeDeviceKey&&deviceRememberKey===activeDeviceKey){
        if(!d.has('rememberMail'))forgetDeviceMailbox()
        else if(cached?.envelope){
          try{localStorage.setItem(deviceMailboxStorageKey,cached.envelope)}catch{toast('浏览器无法保存信箱，本次已解锁')}
        }else toast('信箱未能加密保存，本次已解锁')
      }
      if(session===s&&me?.id===who&&mailUiAvailable()){if(orbitCleanMode)oauthMailboxLocked=null;secret=k;if(page==='mail')mailPage()}
    },pub?'在此设备解锁':'生成备份并登记公钥')
}
function compose(group){
  check(me&&mailAccess&&mailUiAvailable(),'信箱尚未授权')
  const people=roster.members.filter(x=>x.id!==me.id)
  dialog(group?'建立群聊':'新私信',`${orbitReadPreview?'<p class="note">'+previewMailboxNote+'</p>':''}<input id="findMember" type="search" placeholder="搜索成员昵称" autocomplete="off"><div class="choice-list stack">
    ${people.map(m=>`<label class="flex check" data-person="${h(m.login.toLowerCase())}"><input type="${group?'checkbox':'radio'}" name="who" value="${h(m.id)}" ${mail.keys[m.id]?'':'disabled'}>${h(m.login)} ${mail.keys[m.id]?'':'（未开通）'}</label>`).join('')||'<small>暂时没有其他已注册成员</small>'}</div>
    ${group?'<label>群名<input name="topic" maxlength="40" required></label>':''}
    <label>消息<textarea name="text" maxlength="3500" required placeholder="仅会话成员能够解密"></textarea></label>`,async data=>{
      const s=session,who=me.id,ids=data.getAll('who');check(group?ids.length>=2:ids.length===1,group?'至少另选两名成员':'请选择一名收件人')
      const msg=await seal(mail.keys,who,ids,data.get('text'),null,data.get('topic')||'')
      if(s!==session||me?.id!==who||!mailUiAvailable())return
      await sendRequest('Mail',msg)
      if(s!==session||!mailUiAvailable())return
      thread=msg.p.thread;mailPage()
    },group?'建群并发送':'加密发送')
  $('#findMember').oninput=e=>document.querySelectorAll('[data-person]').forEach(n=>n.hidden=!n.dataset.person.includes(e.target.value.toLowerCase()))
}
function mailPage(){
  if(managedMailSelected())return managedMailPage()
  if(orbitManagedMailDisabled()&&orbitActiveCaps?.mailPreview!==true){
    $('#view').innerHTML='<div class="page-head"><h1>站内信</h1></div>'+blank('lock','新版信箱权限已关闭','请联系站长查询站内功能权限。')
    return
  }
  legacyMailPage()
  if(legacyMailReadOnly()){
    const view=$('#view')
    const title=view.querySelector('h1')
    title.textContent='旧加密信箱'
    title.parentElement.insertAdjacentHTML('beforeend','<div class="actions">'+(managedMailAvailable()?btn('managedMailPane','返回新版信箱','back'):'')+
      (mailUiAvailable()&&readMailboxBackup()?btn('backup','下载旧信箱备份','dl'):'')+'</div>')
    title.parentElement.insertAdjacentHTML('afterend','<p class="note space">这里保留原有端到端加密与本机密钥，可读取旧消息及备份。旧加密信箱不接受新的私信。</p>')
  }
}
function legacyMailPage(){
  if(orbitCleanMode&&!mailUiAvailable()){
    const stage=!me?'guest':orbitMailboxPhase
    const copy=({guest:['请先登录','登录 GitHub 后可查看信箱。'],idle:['正在确认信箱权限','题库和评测记录可先使用。'],loading:['正在读取信箱','题库和评测记录可先使用。'],denied:['当前账号未开通信箱','信箱需单独授权；如果你之前能使用，可重新检查。'],error:['暂时读不到信箱','可能是网络延迟，稍后可重试。'],ready:['暂时读不到信箱','请重新检查。']})[stage]
    $('#view').innerHTML='<div class="page-head"><h1>站内信</h1></div>'+blank('mail',copy[0],copy[1],stage==='guest'?btn('login','登录','user','primary'):['loading','idle'].includes(stage)?'':btn('mailRetry','重新检查信箱','sync'))
    return
  }
  if(orbitReadPreview&&!mailUiAvailable()){
    const fallback=blank('lock','联调信箱未开放','只对获单独测试授权的成员开放。正式信箱未变更。')
    $('#view').innerHTML='<div class="page-head"><h1>站内信 · 联调</h1></div>'+fallback
    return
  }
  if(me&&!mailAccess){$('#view').innerHTML=`<div class="page-head"><h1>站内信</h1></div>${blank('lock','信箱暂未授权','题库与评测记录仍可正常使用。信箱需要额外的隐私授权。')}`;return}

  const my=me?.id
  $('#view').innerHTML=`<div class="bar wrap"><h1>站内信${orbitReadPreview&&!orbitCleanMode?' · 联调':''}</h1><div class="actions">${my?btn('refresh','刷新','sync'):''}${secret&&mail.keys[my]?icon('lock','锁定信箱并忘记本机解锁','lock')+(legacyMailReadOnly()?'':btn('group','建群','plus')+btn('compose','写私信','edit','primary')):''}</div></div>${orbitReadPreview?'<p class="note space">'+previewMailboxNote+'</p>':''}<div class="space" id="box"></div>`
  if(!my){$('#box').innerHTML=blank('lock','登录后打开信箱','与小组成员交换消息，或创建加密群聊。',btn('login','成员登录','lock','primary'));return}
  if(!secret&&(autoLoginPending===autoLoginRun||oauthMailboxRestoring)){
    $('#box').innerHTML=blank('mail','正在恢复信箱','如果本机已保存加密解锁信息，将自动打开。');return
  }
  if(!secret||!mail.keys[my]){
    if(legacyMailReadOnly()&&!mail.keys[my]){
      $('#box').innerHTML=blank('lock','没有旧信箱可解锁','这个账号未建立旧加密信箱。请在新版信箱开始通信。')
      return
    }
    const awaiting=secret&&!mail.keys[my]
    $('#box').innerHTML=blank('mail',awaiting?'正在等待公钥入库':mail.keys[my]?'解锁你的信箱':'开通加密信箱','消息正文仅由收件成员的设备解密。请妥善保存个人密钥备份。',awaiting?btn('refresh','刷新进度'):btn('unlock',mail.keys[my]?'解锁信箱':'生成个人密钥','lock','primary'))
    return
  }
  const conversations=Object.entries(mail.threads).filter(([,t])=>t.ids.includes(my)).sort((a,b)=>b[1].messages.at(-1).at.localeCompare(a[1].messages.at(-1).at))
  if(!conversations.length){
    $('#box').innerHTML=blank('mail',pending.size?'信件正在投递':'还没有会话',legacyMailReadOnly()?'这里仅保留旧消息。':'在写私信里搜索已开通信箱的成员。',legacyMailReadOnly()?'':btn('compose','写私信','edit'))
    return
  }
  const title=t=>t.ids.length===2?label(t.ids.find(uid=>uid!==my)):'群聊 · '+t.ids.map(label).join('、')
  $('#box').innerHTML=`<div class="split"><div class="panel"><div class="bar"><h3>会话</h3></div>
     ${conversations.map(([id,t])=>`<button class="choice ${id===thread?'selected':''}" data-a="thread:${h(id)}"><div class="bar"><b>${h(title(t))}</b>${inboxEntry(t,my)?'<span class="badge">'+inboxEntry(t,my)+'</span>':''}</div><small>${time(t.messages.at(-1).at)}</small></button>`).join('')}</div>
     <div id="letters" class="panel">${blank('mail','选择会话','打开会话后可以解密正文。')}</div></div>`
  if(mail.threads[thread]?.ids.includes(my))readLetters($('#letters'),thread,my).catch(e=>toast(friendly(e)))
}
async function readLetters(el,id,uid){
  const t=mail.threads[id],s=session
  el.innerHTML='<small>正在解密…</small>'
  const pageSize=20,shown=t.messages.slice(-pageSize*localPage)
  let transcript='',title='',complete=true
  async function decrypt(m){
    check(session===s&&el.isConnected&&secret)
    const box=orbitV2Reader?await orbitV2Reader.mailLetter(id,m.id,uid):await content(token,'Mail','mail/letters/'+m.id+'.json')
    check(session===s&&secret)
    return openLetter(secret,uid,id,t.ids,m,box)
  }
  if(t.ids.length>2&&shown[0].seq!==1){try{title=(await decrypt(t.messages[0])).topic}catch{}}
  for(const m of shown){
    if(session!==s||!el.isConnected)return
    let body
    try{const item=await decrypt(m);body=item.text;if(item.topic)title=item.topic}
    catch{body='无法解密或尚未同步';complete=false}
    const seen=t.ids.filter(x=>x!==uid&&(t.read[x]||0)>=m.seq).length
    transcript+=`<div class="letter ${m.by===uid?'mine':''}"><small>${h(label(m.by))} · ${time(m.at)}</small><p>${h(body)}</p>${m.by===uid?'<small>'+(seen?'已读 '+seen+'/'+(t.ids.length-1):'未读')+'</small>':''}</div>`
  }
  if(!el.isConnected||s!==session)return
  el.innerHTML=`<h3 class="wrapany">${h(title||t.ids.filter(x=>x!==uid).map(label).join('、'))}</h3>
   <div class="thread space">${t.messages.length>shown.length?btn('older','更早消息'):''}${transcript}</div>
   ${legacyMailReadOnly()?'<p class="note space">这是旧加密会话，不接受新消息。</p>':`<textarea class="space" id="letterText" maxlength="3500" placeholder="写一条加密消息"></textarea><div class="bar space wrap">${complete&&inboxEntry(t,uid)?btn('read','全部标为已读','ok'):'<small>已加密</small>'}${btn('reply','发送','sent','primary')}</div>`}`
  const area=el.querySelector('.thread');if(localPage===1)area.scrollTop=area.scrollHeight
}
let installState='idle', installRequest=null
function installStatus(){
  if(installState==='loading')return '正在查询官方安装包清单…'
  if(installState==='unknown')return '暂无可核实的安装包版本资料：官方版本清单未找到或不可见；不等于没有安装包。'
  if(installState==='failed')return '查询失败，尚不能确定是否有安装包。请重试或查看官方发布记录。'
  if(installState!=='ready')return '尚未查询安装包清单。'
  return allReleases.length?'官方清单中有 '+allReleases.length+' 个已发布版本，请按需查看。':'官方清单中暂无正式安装包；网页版仍可使用。'
}
let webUpdateText='尚未查询网页部署时间。', webUpdatePending=false
function webDeployText(data){
  if(!data||!Array.isArray(data.workflow_runs))throw Error('invalid run list')
  const list=data.workflow_runs.filter(x=>x&&x.path==='.github/workflows/pages.yml'&&x.head_branch==='main'&&x.status==='completed'&&x.conclusion==='success'&&x.event==='workflow_dispatch'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(x.updated_at)&&Number.isFinite(Date.parse(x.updated_at)))
    .sort((a,b)=>Date.parse(b.updated_at)-Date.parse(a.updated_at))
  if(!list.length)return '最近的公开记录中没有可核实的网页部署时间。'
  return '最近成功网页部署的记录更新时间：'+new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(new Date(list[0].updated_at))+'（北京时间；不能据此确认本机缓存版本的发布时间）。'
}
async function checkWebDeployment(){
  if(webUpdatePending)return
  const show=()=>{const n=$('#webDeployTime');if(n)n.textContent=webUpdateText}
  webUpdatePending=true;webUpdateText='正在查询网页部署记录…';show()
  try{
    const r=await fetch('https://api.github.com/repos/Orbit-Oj/Website/actions/runs?branch=main&event=workflow_dispatch&status=success&per_page=30',{credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)})
    if(r.status===404){webUpdateText='暂无可核实的网页部署版本资料：公开记录未找到或不可见。';return}
    if(!r.ok)throw Error('unavailable')
    webUpdateText=webDeployText(await r.json())
  }catch{webUpdateText='网页部署记录查询失败，当前发布时间未能核实。'}
  finally{webUpdatePending=false;show()}
}
function renderInstallStatus(){
  const el=$('#installStatus');if(el)el.textContent=installStatus()
}
function versions(){
  if(installRequest)return installRequest
  installState='loading';renderInstallStatus()
  installRequest=(async()=>{
    try{
      const data=await content('','Releases','versions.json')
      // Validate the official manifest, but do not compare native packages with a web build.
      stableUpdate(data,VERSION)
      allReleases=data.versions
      update=allReleases.length?true:null
      installState='ready'
    }catch(err){allReleases=[];update=null;installState=err?.status===404?'unknown':'failed'}
    finally{
      installRequest=null
      if(!modal.open&&page==='user'&&profileTab==='data')profilePage()
      else if(page==='home'&&!modal.open)render()
    }
  })()
  return installRequest
}
function dataPanel(el){
  const imports=Object.entries(records.sync)
  el.innerHTML=`<div class="split">
   <div class="stack"><section class="panel stack"><h3>数据同步</h3>
   <div class="actions">${btn('homebind','管理 OJ 绑定','link')}${me&&!legacyMailReadOnly()&&mailUiAvailable()&&readMailboxBackup()?btn('backup','下载信箱备份','dl'):''}</div>
   ${imports.filter(([,x])=>x.next!=null&&(elevated(me)||me.links[x.oj]===x.handle)).map(([slot,x])=>`<div class="bar">${h(x.handle)} · ${h(platName[x.oj])}${btn('batch:'+slot,'导入下一批')}</div>`).join('')}
   </section></div>
   <div class="stack"><div class="panel stack"><h3>本机数据</h3><div class="actions">${btn('progress','导出进度','dl')}${btn('restore','恢复进度')}${btn('pack','导入题包','plus')}</div><small>导出包含当前档案的代码草稿、收藏和自记状态，不含登录凭证与信箱。</small></div>
   <div class="panel stack"><div class="bar"><h3>网页版本</h3>${pill('v'+VERSION)}</div>
   <small>当前网页界面构建：<code>${h(orbitWebVersion.build)}</code>。构建编号不是发布时间。</small>
   ${!orbitReadPreview?`<small id="webDeployTime" role="status">${h(webUpdateText)}</small><div class="actions">${btn('webDeployTime','查询 GitHub Pages 更新时间','sync')}${ext('https://github.com/Orbit-Oj/Website/actions/workflows/pages.yml','查看 GitHub Pages 部署记录')}</div>`:'<small>此构建不提供 GitHub Pages 部署时间查询；请查阅所在站点的正式发布记录。</small>'}
   <h3>独立安装包</h3><small>安装包单独发布，与网页和 Orbit Helper 插件版本无关。</small>
   <small id="installStatus" role="status">${h(installStatus())}</small>
   <div class="actions">${btn('versions','检查安装包','sync')}${ext('https://github.com/Orbit-Oj/Releases/releases','安装包发布记录')}</div>
   ${allReleases.slice(0,5).map((v,n)=>`<details><summary>v${h(v.version)}</summary><p>${h(v.notes)}</p>${v.files.map((f,i)=>`<div class="actions space">${ext(f.url,f.name)}${btn('verify:'+n+':'+i,'校验文件')}</div>`).join('')}</details>`).join('')}</div>
   <section class="panel"><h3>操作状态</h3>${requestStatusMarkup()}${me?.role==='owner'?'<div class="space actions">'+btn('probe:Mail','信箱写入自检')+btn('probe:Submissions','记录写入自检')+'</div>':''}</section></div></div>`
}

async function act(action,button){
  const [a,...tail]=action.split(':'),k=tail.join(':')
  if(!orbitActionAvailable(a)){toast('新版登录预览目前只读。');return}
  if(a==='close')modal.close()
  if(a==='requestFeedback'){modal.close();dockToast();toastNode.hidden=true;currentTopic='';tabForum='站务反馈';go('forum');return}
  if(a==='nav'){
    if(k==='mail'&&managedMailAvailable())managedMail.pane='new'
    if(k==='admin'&&!canOpenAdmin())return
    if(k==='tickets'){if(!orbitCleanMode)return;resetTicketsUi()}
    if(k==='bank'||k==='saved')matchClear()
    if(k==='lists')currentList=''
    if(k==='contest')contestId=''
    if(k==='forum')currentTopic=''
    if(k==='user'){profileTab='overview';if(memberProfilesAvailable())void syncOwnMemberProfile({retry:true})}
    go(k);return
  }
  if(a.startsWith('adminPermissions')){await memberPermissionsAction(a,k);return}
  if(a.startsWith('ticket-')){await ticketsAction(a,k);return}
  if(a.startsWith('managedMail')){await managedMailAction(a,k);return}
  if(a.startsWith('admin-')){await adminAction(a,k);return}
  await portalAction(a,k)
  if(a==='reloadOrbitBank'){if(!orbitCleanMode||(!await restorePublicCatalog()&&!hasPublicStarter()))await loadOrbitCatalog()}
  if(a==='mailRetry'&&canUseLegacyMailUi())await loadLiveMailbox()
  if(a==='retryLiveRecords')await loadLiveRecords()
  if(a==='retryIdentity')await restoreOrbitV2()
  if(a==='login')login()
  if(a==='loginLegacy'||a==='loginUnlock')login(false,true)
  if(a==='newLogin'&&orbitHostedFrontDoor)openHostedLogin()
  if(a==='loginToken')login(true)
  if(a==='forgetDeviceCredential')confirmForgetDeviceCredential()
  if(a==='register')register()
  if(a==='registerLegacy')register(true)
  if(a==='roleRequest')roleRequest(k)
  if(a==='logout'){
    if(orbitV2Reader){await orbitV2Reader.logout();logout();return}
    autoLoginRun++;const forgotten=await forgetDeviceCredential();logout();if(!forgotten)toast('未能删除本机凭证，请清除该站点的浏览器数据')
  }
  if(a==='refresh')await refresh()
  if(a==='networkNormal'&&orbitCleanMode){setOrbitNetworkLite(false);render();return restorePublicCatalog()}
  if(a==='reloadPublic'){return restorePublicCatalog()}
  if(a==='hide'){filter.hide=!filter.hide;catalog()}
  if(a==='clear'){matchClear();catalog()}
  if(a==='task'){taskReturn=page==='task'?'bank':page;active=itemOf(k)?.id||k;part='0';go('task')}
  if(a==='part'){part=k;taskPage()}
  if(a==='fav'){save('fav.'+k,!local('fav.'+k));page==='task'?taskPage():catalog()}
  if(a==='mark'){save('done.'+active,!local('done.'+active));taskPage()}
  if(a==='bankPage'){goProblemPage(Number(k));return}
  if(a==='pack')importPack()
  if(a==='paper')await loadPaper()
  if(a==='openIde'||a==='closeIde'){setIdePanel(a==='openIde');return}
  if(a==='toStory')$('.story').scrollIntoView({block:'start'})
  if(a==='ideSamples'||a==='ideCustom'){ideRun(a);return}
  if(a==='ideStop'){ideStop('已停止本地测试。');return}
  if(a==='editorTheme'){toggleEditorTheme();return}
  if(a==='downloadCode'){
    const link=document.createElement('a')
    link.href=URL.createObjectURL(new Blob([$('#code').value],{type:'text/plain;charset=utf-8'}))
    link.download=active+'.cpp';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),3000)
  }
  if(a==='copy'){
    try{await navigator.clipboard.writeText($('#code').value);toast('代码已复制')}
    catch{$('#code').select();toast('代码已选中，请手动复制')}
  }
  if(a==='atSync')return syncAtResult()
  if(a==='cfResultSync')return syncCfResult()
  if(a==='helperSetup'||a==='helperRecheck')return configureOrbitHelper(a==='helperSetup')
  if(a==='remote')return submitRemote()
  if(a==='assistantFocus')return assistantControl('focus')
  if(a==='assistantRefresh')return assistantControl('status')
  if(a==='assistantResume')return assistantControl('resume')
  if(a==='ybtResultSync')return ybtResultSync()
  if(a==='ybtResultRead')return await ybtResultRead()
  if(a==='ybtResultResume')return await syncYbtCloud(true)
  if(a==='myHistory')return ownHistory(k)
  if(a==='archive'){
    if(!me)return login()
    const code=validateSource($('#code').value)
    const req=request('record',{task:active,code,language:'C++17'})
    dialog('归档到小组',`<p>${h(active)} · C++17 · ${enc.encode(code).length} 字节</p><p class="note">${orbitCleanMode?'代码会保存到新版小组，已批准的成员可查看源码。不会提交到原站，也不改旧站记录。':orbitReadPreview?'代码只保存在联调草稿，不会提交至原站或修改正式记录。当前联调仅显示归档记录。':'本次代码会向所有已注册成员公开。归档后普通成员不能修改。此操作不发往原站评测。'}</p>`,async()=>sendRequest('Submissions',req),'确认归档')
  }
  if(a==='code'||a==='edit'){
    const original=records.records[k],s=session
    check(original,'归档记录不存在')
    const code=orbitCleanMode&&a==='code'?await orbitV2Reader.archiveSource(k):original.source?await content(token,'Submissions',original.source,true):null
    if(session!==s)return
    if(a==='code')dialog('代码 · '+original.task,'<pre>'+h(code)+'</pre>')
    else {
      check(elevated(me))
      dialog('管理修订 · '+original.task,`<label>判定<input name="verdict" maxlength="48" value="${h(original.result)}" required></label>
       <label>分数<input type="number" step="any" name="score" value="${h(original.score)}"></label>${code!==null?'<label>代码快照<textarea class="mono" name="code">'+h(code)+'</textarea></label>':''}
       <label>修订原因<input required name="note" maxlength="200"></label><small>原版本和修订者保留在版本历史中。</small>`,
       async d=>{
         const p={key:k,rev:original.rev,result:d.get('verdict'),note:d.get('note'),score:d.get('score')===''?null:Number(d.get('score'))}
         if(code!==null)p.code=validateSource(d.get('code'))
         await sendRequest('Submissions',request('edit',p))
       },'提交修订')
    }
  }
  if(a==='import')importDialog()
  if(a==='importLuoguPractice'){
    check(orbitV2Reader&&me?.links?.lg&&orbitActiveCaps?.luoguPracticeImport===true,'请先绑定并审核本人的洛谷账号')
    const id=uuid(),who=me.id,s=session
    dialog('导入洛谷练习', `<p>从本人绑定账号的公开练习页读取已通过和尝试过的题目。仅导入本站支持的 P、B 题号，不读取源码或单次提交判定。</p><div class="actions">${ext('https://www.luogu.com.cn/user/'+h(me.links.lg)+'/practice','查看原站已做题目')}</div>`, async()=>{
      try{
        const result=await orbitV2Reader.importLuoguPractice(id)
        if(s!==session||me?.id!==who)return
        const rows=await orbitV2Reader.records()
        if(s===session&&me?.id===who){records=rows;render();toast(result)}
      }catch(error){
        if(error.status===502)throw Error('暂时无法读取绑定账号的公开练习页，原有进度未改变。')
        if(error.status===429)throw Error('导入间隔为 10 分钟，请稍后再试。')
        throw error
      }
    },'导入题号')
  }
  if(a==='sync'){
    if(orbitReadPreview){
      check(k==='cf'&&orbitActiveCaps?.cfPracticeImport===true&&me?.links?.cf,'请先绑定并审核本人的 Codeforces 账号')
      const next=records.sync?.['cf:'+me.links.cf.toLowerCase()]?.next
      const step=Number.isSafeInteger(next)&&next>0&&next<=181?next:null
      dialog('导入 Codeforces 练习', `<p>从公开 API 读取本人记录，每次最多 20 条，不包含源码。</p>${step===null?'':'<label class="flex"><input type="checkbox" name="latest">重新导入最近 20 条</label>'}`,
        async d=>sendRequest('Submissions',request('sync',{oj:'cf',cursor:d.has('latest')?0:step??0})),step===null?'导入最近 20 条':'继续导入下一批')
    }else{await sendRequest('Submissions',request('sync',{oj:k}));modal.close()}
  }
  if(a==='batch'){
    const {oj,handle,next}=records.sync[k]
    await sendRequest('Submissions',elevated(me)?request('import',{oj,handle,cursor:next}):request('sync',{oj,cursor:next}))
  }
  if(a==='unlock'&&canUseLegacyMailUi()&&(!legacyMailReadOnly()||mail.keys[me.id]))mailboxSetup()
  if(a==='backup'&&me&&canUseLegacyMailUi()&&mailUiAvailable())exportMailboxBackup(me.id,readMailboxBackup())
  if(a==='lock'&&canUseLegacyMailUi()){
    cancelOAuthMailboxRestore();secret=null
    if(orbitCleanMode&&me){
      const who=me.id,s=session;oauthMailboxLocked=who
      try{await localOAuthMailbox('delete',who)}catch{if(session===s)toast('未能删除信箱解锁缓存，请清除该站点的浏览器数据')}
      if(session===s&&me?.id===who&&page==='mail')mailPage()
    }else{
      const forgotten=forgetDeviceMailbox();mailPage();if(!forgotten)toast('未能删除信箱解锁缓存，请清除该站点的浏览器数据')
    }
  }
  if(a==='thread'&&canUseLegacyMailUi()){thread=k;localPage=1;mailPage()}
  if(a==='older'&&canUseLegacyMailUi()){localPage++;mailPage()}
  if((a==='compose'||a==='group')&&!legacyMailReadOnly())compose(a==='group')
  if(a==='read'&&!legacyMailReadOnly()){await sendRequest('Mail',request('read',{thread,seq:mail.threads[thread].messages.length}));if(orbitReadPreview&&page==='mail')mailPage()}
  if(a==='reply'&&!legacyMailReadOnly()){
    const area=$('#letterText'),txt=area.value,s=session,who=me.id
    const msg=await seal(mail.keys,who,mail.threads[thread].ids,txt,thread)
    if(s!==session||me?.id!==who||!mailUiAvailable())return
    await sendRequest('Mail',msg)
    if(s===session&&area.value===txt){area.value='';if(orbitReadPreview&&page==='mail'&&area.isConnected)mailPage()}
  }
  if(a==='progress'){
    const data={}
    const prefix=storeKey('')
    for(const stored of Object.keys(localStorage)){
      if(!stored.startsWith(prefix))continue
      const k=stored.slice(prefix.length)
      if(/^(?:fav|done|draft)\./.test(k)&&itemOf(k.slice(k.indexOf('.')+1)))data[k]=local(k)
    }
    download('Orbit-Progress.json',{version:1,data})
  }
  if(a==='restore')dialog('恢复个人进度','<p>备份中的同名草稿会覆盖本机版本。</p><input type="file" name="json" accept=".json" required>',async d=>{
    const f=d.get('json');check(f.size<8e6)
    const data=JSON.parse(await f.text());check(data.version===1)
    const entries=Object.entries(data.data)
    for(const [key,val] of entries)check(/^(fav|done|draft)\.[\w.-]{1,60}$/.test(key)&&(key.startsWith('draft.')?typeof val==='string':typeof val==='boolean'))
    for(const [key,val] of entries)check(save(key,val),'空间不足')
    toast('已导入 '+entries.length+' 项')
  },'恢复并覆盖')
  if(a==='probe'){
    check(me?.role==='owner','仅站长可发起写入自检')
    await sendRequest(k,request('probe',{}));profilePage()
  }
  if(a==='webDeployTime'){if(!orbitReadPreview)await checkWebDeployment();return}
  if(a==='versions'){
    await versions()
    toast(installStatus())}
  if(a==='verify'){
    const file=allReleases[Number(tail[0])].files[Number(tail[1])]
    dialog('核对安装包',`<p>${h(file.name)}</p><pre>${h(file.sha256)}</pre><input type="file" name="package" required>`,async d=>{
      const f=d.get('package')
      check(f.size===file.size&&await hash(await f.arrayBuffer())===file.sha256,'校验失败，请勿使用该文件')
      toast('SHA-256 与发布清单一致')
    },'在本机校验')
  }
}
document.addEventListener('click',async e=>{
  const difficultyPicker=$('#bank-difficulty[open]')
  if(difficultyPicker&&!difficultyPicker.contains(e.target))difficultyPicker.open=false
  if(e.target.id==='shade'){closeExplicitDrawer();return}
  const b=e.target.closest('button[data-a]')
  if(!b||b.disabled)return
  b.disabled=true
  try{await act(b.dataset.a,b)}catch(err){if(modal.open)showError(modal.querySelector('.warn'),err);else toast(friendly(err),err?.requestFailure===true)}
  finally{b.disabled=false}
})
modal.addEventListener('close',()=>{if(!modal.open){dockToast();modal.innerHTML=''}})
window.addEventListener('pagehide',()=>{if(me)logout()})

