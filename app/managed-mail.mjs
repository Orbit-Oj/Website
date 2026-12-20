// Managed, opt-in mailbox. All messages and in-flight drafts stay in memory only.
let managedMail
function resetManagedMail(){
  managedMail={pane:'new',index:null,indexPhase:'idle',selected:null,detail:null,detailPhase:'idle',olderPhase:'idle',readRun:0,attempt:null,search:'',drafts:Object.create(null),inlineError:'',inlineConsent:false,inlineAllowed:false,jump:false,prepended:false}
}
resetManagedMail()
const managedMailAvailable=()=>!!(orbitCleanMode&&me&&orbitActiveCaps?.managedMail===true&&!orbitManagedMailDisabled())
const managedLegacyMailAvailable=()=>managedMailAvailable()&&orbitActiveCaps?.mailPreview===true
const managedMailSelected=()=>managedMailAvailable()&&(managedMail.pane!=='old'||!managedLegacyMailAvailable())
const managedMailDisclaimer='新版不是端到端加密。消息会保存到站点服务器，服务器在提供收发功能时可解密正文。旧信件和备份不会迁移。'
const managedMailName=id=>managedMail.index?.recipients.find(p=>p.id===id)?.login||label(id)
const managedMailTitle=t=>t.participantIds.filter(id=>id!==me.id).map(managedMailName).join('、')
const managedMailShows=()=>page==='mail'&&managedMailSelected()
const managedMailPaint=()=>{if(managedMailShows()&&!modal.open)managedMailPage()}
function managedMailAvatar(name,style='',id){
  const first=Array.from(String(name||'?').trim())[0]||'?'
  return '<span class="mail-chat-avatar '+style+'" aria-hidden="true"><span>'+h(first.toUpperCase())+'</span>'+githubAvatarImage(id,true)+'</span>'
}
function managedChatListTime(value){
  const date=new Date(value),today=new Date()
  if(!Number.isFinite(date.getTime()))return ''
  return date.toDateString()===today.toDateString()
    ?date.toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false})
    :date.toLocaleDateString('zh-CN',{month:'numeric',day:'numeric'})
}
function managedThreadList(m){
  const key=String(m.search||'').trim().toLocaleLowerCase()
  const rows=m.index.threads.filter(t=>!key||managedMailTitle(t).toLocaleLowerCase().includes(key))
  return rows.length?rows.map(t=>{
    const title=managedMailTitle(t)
    const peer=t.participantIds.length===2?t.participantIds.find(id=>id!==me.id):null
    return '<button type="button" class="mail-chat-choice" aria-pressed="'+(t.id===m.selected)+'" data-a="managedMailThread:'+h(t.id)+'">'+managedMailAvatar(title,'',peer)+
      '<span class="mail-chat-choice-copy"><b title="'+h(title)+'">'+h(title)+'</b><small>'+h(t.participantIds.length>2?'群聊':'私信')+'</small></span><time datetime="'+h(t.updatedAt)+'" title="'+h(time(t.updatedAt))+'">'+h(managedChatListTime(t.updatedAt))+'</time></button>'
  }).join(''):'<p class="mail-chat-list-empty">'+(key?'没有匹配的会话。':'暂无会话。点「写消息」开始聊天。')+'</p>'
}
function managedInlineComposer(m,t){
  const pending=m.attempt?.payload
  const retry=pending?.thread===t.id, busy=m.attempt?.busy===true
  const other=!!pending&&!retry
  const hasDraft=retry?pending.text:typeof m.drafts[t.id]==='string'?m.drafts[t.id]:''
  const notice=m.inlineError?'<p class="mail-chat-error" role="status">'+h(m.inlineError)+'</p>':''
  if(other)return '<div class="mail-chat-composer">'+notice+'<small>有一条消息的发送结果尚未确认，请先确认该条消息。</small></div>'
  return '<form class="mail-chat-composer" id="mail-chat-reply" data-chat-thread="'+h(t.id)+'"><textarea name="inlineReply" aria-label="输入消息" placeholder="输入消息…" maxlength="4096" autocomplete="off" required'+(retry||busy?' readonly':'')+'>'+h(hasDraft)+'</textarea>'+notice+
    '<div class="mail-chat-sendbar">'+(!m.inlineConsent?'<label><input type="checkbox" name="inlinePrivacy"'+(m.inlineAllowed?' checked':'')+' required> 我知道这条消息不是端到端加密</label>':'<small>Ctrl + Enter 发送</small>')+'<button class="mail-chat-send" type="submit"'+(busy?' disabled':'')+'>'+(busy?'发送中…':retry?'重试发送':'发送')+'</button></div></form>'
}
function managedMailPage(){
  const m=managedMail, view=$('#view')
  const priorFeed=view.querySelector('.mail-chat-feed'), oldHeight=priorFeed?.scrollHeight??0, oldTop=priorFeed?.scrollTop??0
  const priorThread=view.querySelector('.mail-chat-room')?.dataset.chatThread
  const focused=document.activeElement?.getAttribute('name')
  const selection=focused==='inlineReply'?[document.activeElement.selectionStart,document.activeElement.selectionEnd]:null
  const unavailable=m.indexPhase==='blocked'
  const loading=m.indexPhase==='loading'||m.indexPhase==='idle'
  const header='<div class="page-head bar wrap mail-chat-title"><h1>新版信箱</h1><div class="actions">'+(managedLegacyMailAvailable()?btn('managedMailLegacy','旧加密信箱','lock'):'')+(!loading?btn('managedMailRefresh','刷新新版信箱','sync'):'')+(!unavailable&&m.index?(m.attempt?btn('managedMailCompose',m.attempt.busy?'发送处理中':'重新确认发送','sent'):btn('managedMailCompose','写消息','edit','primary')):'')+'</div></div><p class="mail-chat-privacy">'+managedMailDisclaimer+'</p>'
  let body=''
  if(unavailable)body=blank('lock','新版信箱暂不可用','没有访问权限，或功能暂未开通。'+(managedLegacyMailAvailable()?'仍可打开旧加密信箱。':''))
  else if(!m.index)body=loading?'<p role="status">正在读取新版信箱…</p>':blank('mail','暂时读不到新版信箱','网络或服务暂不可用。',btn('managedMailRefresh','重试读取','sync'))
  else{
    const t=m.detail?.thread
    const activeThread=t||m.index.threads.find(x=>x.id===m.selected)
    const name=activeThread?managedMailTitle(activeThread):'选择会话'
    const display=m.detailPhase==='loading'?'<p class="mail-chat-list-empty" role="status">正在读取消息…</p>':
      m.detailPhase==='error'?blank('mail','暂时读不到消息','可以重试这一会话。',btn('managedMailThread:'+m.selected,'重试读取','sync')):
      m.detailPhase==='blocked'?blank('lock','此会话不可用','会话可能不存在，或你已无权打开。'):
      t?(m.detail.nextBefore?'<div class="mail-chat-older">'+(m.olderPhase==='loading'?'<small role="status">正在读取更早消息…</small>':btn('managedMailOlder',m.olderPhase==='error'?'重试更早消息':'加载更早消息','sync'))+'</div>':'')+
        (m.detail.messages.length?m.detail.messages.map((a,i,all)=>{
          const own=a.by===me.id, sender=managedMailName(a.by)
          const separated=!i||Math.abs(Date.parse(a.at)-Date.parse(all[i-1].at))>=300000
          return (separated?'<div class="mail-chat-stamp">'+h(time(a.at))+'</div>':'')+'<div class="mail-chat-line'+(own?' mine':'')+'">'+managedMailAvatar(sender,own?'own':'',a.by)+
            '<div class="letter '+(own?'mine':'')+'">'+(!own&&t.participantIds.length>2?'<small>'+h(sender)+'</small>':'')+'<p>'+h(a.text)+'</p></div></div>'
        }).join(''):'<p class="mail-chat-list-empty">还没有消息。</p>'):
        blank('mail','选择会话','从左侧选择会话，或写一条新消息。')
    body=(m.indexPhase==='error'?'<p class="note space" role="status">刷新失败，暂时无法确认是否有新消息。 '+btn('managedMailRefresh','重新读取','sync')+'</p>':'')+
      '<div class="mail-chat-frame'+(m.selected?' has-conversation':'')+'"><section class="mail-chat-sidebar" aria-label="会话列表"><div class="mail-chat-list-head"><h2>会话</h2><input name="chatSearch" type="search" aria-label="搜索会话" placeholder="搜索会话" value="'+h(m.search)+'"></div><div class="mail-chat-list" id="mail-chat-threads">'+managedThreadList(m)+'</div></section>'+
      '<section class="mail-chat-room" aria-label="聊天区" data-chat-thread="'+h(m.selected||'')+'"><header class="mail-chat-room-head">'+(m.selected?'<button type="button" class="mail-chat-back" data-a="managedMailBack">‹ 会话</button>':'')+'<h2 class="wrapany">'+h(name)+'</h2><small>'+(activeThread?.participantIds.length>2?activeThread.participantIds.length+' 人':'')+'</small></header>'+
      '<div class="mail-chat-feed" aria-label="聊天记录" tabindex="0">'+display+'</div>'+(t&&m.detailPhase==='ready'?managedInlineComposer(m,t):'')+'</section></div>'
  }
  view.innerHTML=header+body
  const finder=view.querySelector('[name="chatSearch"]')
  if(finder){
    finder.oninput=()=>{m.search=finder.value;view.querySelector('#mail-chat-threads').innerHTML=managedThreadList(m)}
    if(focused==='chatSearch')finder.focus({preventScroll:true})
  }
  const reply=view.querySelector('#mail-chat-reply')
  if(reply){
    const field=reply.elements.inlineReply, consent=reply.elements.inlinePrivacy
    field.oninput=()=>{m.drafts[reply.dataset.chatThread]=field.value}
    if(consent)consent.onchange=()=>{m.inlineAllowed=consent.checked}
    field.onkeydown=e=>{if((e.ctrlKey||e.metaKey)&&e.key==='Enter'&&!e.isComposing){e.preventDefault();reply.requestSubmit()}}
    reply.onsubmit=e=>{e.preventDefault();void sendInlineManagedMail(reply)}
    if(selection&&priorThread===reply.dataset.chatThread&&!field.readOnly){
      field.focus({preventScroll:true});field.setSelectionRange(...selection)
    }
  }
  const feed=view.querySelector('.mail-chat-feed')
  if(feed){
    if(m.prepended&&priorThread===m.selected){feed.scrollTop=Math.max(0,oldTop+feed.scrollHeight-oldHeight);m.prepended=false}
    else if(m.jump&&m.detailPhase==='ready'){feed.scrollTop=feed.scrollHeight;m.jump=false}
    else if(priorThread===m.selected&&priorFeed)feed.scrollTop=oldTop
  }
  if(m.indexPhase==='idle')void refreshManagedMail()
}
async function refreshManagedMail({paint=true}={}){
  if(!managedMailAvailable()||managedMail.indexPhase==='loading')return
  const m=managedMail,who=me.id,serial=session
  const active=()=>session===serial&&me?.id===who&&managedMail===m&&managedMailAvailable()
  m.indexPhase='loading'
  if(paint)managedMailPaint()
  try{
    const index=await orbitV2Reader.managedIndex(who)
    if(!active())return
    m.index=index
    m.indexPhase='ready'
    if(!m.selected&&index.threads.length&&managedMailShows()&&matchMedia('(min-width:821px)').matches)void openManagedMailThread(index.threads[0].id)
  }catch(e){
    if(!active())return
    if(e.status===401){logout();return}
    if(e.status===403||e.status===404){
      m.indexPhase='blocked';m.index=null;m.detail=null;m.selected=null;m.detailPhase='idle';m.readRun++;m.drafts=Object.create(null)
      if(!m.attempt?.busy)m.attempt=null
    }else m.indexPhase='error'
  }finally{if(active())managedMailPaint()}
}
async function openManagedMailThread(id){
  if(!managedMailAvailable()||!isId(id))return
  const m=managedMail,who=me.id,serial=session,run=++m.readRun
  const active=()=>session===serial&&me?.id===who&&managedMail===m&&m.readRun===run&&managedMailAvailable()
  m.selected=id;m.detail=null;m.detailPhase='loading';m.olderPhase='idle';m.inlineError='';m.jump=true;m.prepended=false
  managedMailPaint()
  try{
    const detail=await orbitV2Reader.managedRead(id,who)
    if(!active())return
    m.detail=detail;m.detailPhase='ready'
  }catch(e){
    if(!active())return
    if(e.status===401){logout();return}
    m.detailPhase=e.status===403||e.status===404?'blocked':'error'
  }finally{if(active())managedMailPaint()}
}
async function loadOlderManagedMail(){
  if(!managedMailSelected()||!managedMail.detail?.nextBefore||managedMail.olderPhase==='loading')return
  const m=managedMail,who=me.id,serial=session,run=m.readRun,prior=m.detail
  const active=()=>session===serial&&me?.id===who&&managedMail===m&&m.readRun===run&&managedMailAvailable()
  m.olderPhase='loading'
  managedMailPaint()
  try{
    const earlier=await orbitV2Reader.managedRead(prior.thread.id,who,prior.nextBefore)
    if(!active())return
    const newer=new Set(prior.messages.map(x=>x.id))
    m.detail={...prior,nextBefore:earlier.nextBefore,messages:earlier.messages.filter(x=>!newer.has(x.id)).concat(prior.messages)}
    m.prepended=true
    m.olderPhase='idle'
  }catch(e){
    if(!active())return
    if(e.status===401){logout();return}
    if(e.status===403||e.status===404){m.detail=null;m.detailPhase='blocked'}
    else m.olderPhase='error'
  }finally{if(active())managedMailPaint()}
}
async function refreshSelectedManagedMail(){
  const selected=managedMail.selected
  await Promise.all([refreshManagedMail(),...(selected?[openManagedMailThread(selected)]:[])])
}
async function dispatchManagedMail(m,attempt,active){
  attempt.busy=true
  try{
    const result=await orbitV2Reader.managedSend(attempt.payload)
    if(!active())return
    if(attempt.payload.thread)delete m.drafts[attempt.payload.thread]
    m.attempt=null
    m.inlineError=''
    void refreshManagedMail({paint:false})
    void openManagedMailThread(result.thread)
    toast('消息已发送。')
  }catch(e){
    if(!active())return
    if(e.status===401){logout();return}
    if([400,403,404,409].includes(e.status)){
      m.attempt=null
      if(e.status===403||e.status===404){
        if(attempt.payload.thread)delete m.drafts[attempt.payload.thread]
        m.detail=null;m.selected=null;m.detailPhase='idle';m.readRun++
        void refreshManagedMail({paint:false})
      }
      throw Error(e.status===403||e.status===404?'未能发送：会话或信箱不可用。':'未能发送：消息请求不符合要求。')
    }
    throw Error(e.status===429?'发送太频繁，稍后可重试同一条消息。':'发送结果未确认，请重试同一条消息。')
  }finally{attempt.busy=false}
}
async function sendInlineManagedMail(form){
  const m=managedMail,who=me?.id,serial=session,thread=form.dataset.chatThread
  const active=()=>session===serial&&me?.id===who&&managedMail===m&&managedMailAvailable()
  if(!active()||!managedMailShows()||m.selected!==thread||m.detail?.thread.id!==thread||m.attempt?.busy)return
  const pending=m.attempt
  if(pending&&pending.payload.thread!==thread)return
  const data=new FormData(form)
  if(!m.inlineConsent&&!data.has('inlinePrivacy'))return
  const text=pending?.payload.text||String(data.get('inlineReply')||'').trim()
  if(!text||new TextEncoder().encode(text).length>4096){
    m.inlineError='消息不能为空，且不能超过 4096 字节。';managedMailPaint();return
  }
  m.inlineConsent=true
  m.inlineAllowed=true
  m.inlineError=''
  const attempt=pending||(m.attempt={payload:{id:uuid(),thread,text},busy:false})
  const send=dispatchManagedMail(m,attempt,active)
  managedMailPaint()
  try{await send}
  catch(e){if(active())m.inlineError=e.message}
  finally{if(active())managedMailPaint()}
}
function composeManagedMail(selected,recipient){
  if(!managedMailShows()||!managedMail.index)return
  const m=managedMail,who=me.id,serial=session
  const active=()=>session===serial&&me?.id===who&&managedMail===m&&managedMailAvailable()
  if(m.attempt?.busy){toast('这条消息还在发送，请稍等。');return}
  const prior=m.attempt?.payload
  if(recipient&&(prior||!m.index.recipients.some(p=>p.id===recipient))){toast('此收件人暂不可用，或已有消息等待确认');return}
  const thread=prior?.thread||(!prior&&m.detail?.thread.id===selected?selected:null)
  const title=thread?'回复新版会话':'写新版消息'
  const people=thread?'':prior?'<p>收件人：'+h(prior.recipients.map(managedMailName).join('、'))+'</p>':
    recipient?'<p>收件人：'+h(managedMailName(recipient))+'</p><input type="hidden" name="managedTo" value="'+h(recipient)+'">':
    m.index.recipients.length?'<fieldset><legend>选择 1–7 位收件人</legend>'+m.index.recipients.map(p=>'<label class="flex"><input type="checkbox" name="managedTo" value="'+h(p.id)+'"> '+h(p.login)+'</label>').join('')+'</fieldset>':
      '<p>暂无可用收件人。</p>'
  if(!thread&&!prior&&!m.index.recipients.length){toast('暂无可用收件人。');return}
  dialog(title,'<p class="note">'+managedMailDisclaimer+'</p>'+people+
    (prior?'<p class="note">上一条消息的结果尚未确认。重试会沿用同一投递编号，不会重复发送。</p>':'')+
    '<label>消息<textarea name="managedText" required maxlength="4096" autocomplete="off"'+(prior?' readonly':'')+'>'+h(prior?.text||'')+'</textarea></label><label class="flex"><input type="checkbox" name="managedPrivacy" required> 我知道这条消息不是端到端加密</label>',
    async data=>{
      if(!active())return
      check(data.has('managedPrivacy'),'请先确认新版信箱的隐私提示')
      if(m.attempt?.busy)return false
      let attempt=m.attempt
      if(!attempt){
        const text=String(data.get('managedText')||'').trim(),recipients=data.getAll('managedTo')
        check(text&&new TextEncoder().encode(text).length<=4096,'消息须在 4096 字节内')
        check(thread||recipients.length>=1&&recipients.length<=7&&new Set(recipients).size===recipients.length&&recipients.every(id=>m.index.recipients.some(p=>p.id===id)),'请选择 1–7 位收件人')
        attempt=m.attempt={payload:{id:uuid(),...(thread?{thread}:{recipients}),text},busy:false}
      }
      try{await dispatchManagedMail(m,attempt,active)}
      catch(e){
        if(!active())return
        // Uncertain results must retry the exact same payload and UUID.
        if(m.attempt===attempt){
          const area=modal.querySelector('textarea[name="managedText"]')
          if(area){area.value=attempt.payload.text;area.readOnly=true}
          for(const input of modal.querySelectorAll('input[name="managedTo"]'))input.disabled=true
        }
        throw e
      }
    },prior?'重试发送原消息':'发送到新版信箱')
}
async function managedMailAction(a,id){
  if(!managedMailAvailable()||page!=='mail')return
  if(a==='managedMailLegacy'&&managedLegacyMailAvailable()){
    managedMail.pane='old'
    mailPage()
    if(!mailAccess&&orbitMailboxPhase==='idle')void loadLiveMailbox(orbitActiveCaps)
  }else if(a==='managedMailPane'){
    managedMail.pane='new'
    managedMailPage()
  }else if(managedMailSelected()){
    if(a==='managedMailRefresh')await refreshSelectedManagedMail()
    if(a==='managedMailThread')await openManagedMailThread(id)
    if(a==='managedMailBack'){
      const m=managedMail
      m.selected=null;m.detail=null;m.detailPhase='idle';m.readRun++;m.inlineError=''
      managedMailPage()
      $('#mail-chat-threads button')?.focus({preventScroll:true})
    }
    if(a==='managedMailOlder')await loadOlderManagedMail()
    if(a==='managedMailCompose')composeManagedMail(id)
  }
}
modal.addEventListener('close',()=>{
  if(!modal.open&&modal.querySelector('textarea[name="managedText"]'))modal.replaceChildren()
  managedMailPaint()
})
