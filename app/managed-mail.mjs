// Managed, opt-in mailbox. All messages and in-flight drafts stay in memory only.
let managedMail
function resetManagedMail(){
  managedMail={pane:'new',index:null,indexPhase:'idle',selected:null,detail:null,detailPhase:'idle',olderPhase:'idle',readRun:0,attempt:null}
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
function managedMailPage(){
  const m=managedMail
  const unavailable=m.indexPhase==='blocked'
  const loading=m.indexPhase==='loading'||m.indexPhase==='idle'
  const header='<div class="page-head bar wrap"><h1>新版信箱</h1><div class="actions">'+(managedLegacyMailAvailable()?btn('managedMailLegacy','旧加密信箱','lock'):'')+(!loading?btn('managedMailRefresh','刷新新版信箱','sync'):'')+(!unavailable&&m.index?(m.attempt?btn('managedMailCompose',m.attempt.busy?'发送处理中':'重新确认发送','sent'):btn('managedMailCompose','写消息','edit','primary')):'')+'</div></div><p class="note space">'+managedMailDisclaimer+'</p>'
  let body=''
  if(unavailable)body=blank('lock','新版信箱暂不可用','没有访问权限，或功能暂未开通。'+(managedLegacyMailAvailable()?'仍可打开旧加密信箱。':''))
  else if(!m.index)body=loading?'<p role="status">正在读取新版信箱…</p>':blank('mail','暂时读不到新版信箱','网络或服务暂不可用。',btn('managedMailRefresh','重试读取','sync'))
  else{
    const t=m.detail?.thread
    const details=m.detailPhase==='loading'?'<p role="status">正在读取消息…</p>':
      m.detailPhase==='error'?blank('mail','暂时读不到消息','可以重试这一会话。',btn('managedMailThread:'+m.selected,'重试读取','sync')):
      m.detailPhase==='blocked'?blank('lock','此会话不可用','会话可能不存在，或你已无权打开。'):
      t?'<h3 class="wrapany">'+h(managedMailTitle(t))+'</h3><div class="thread space">'+
        (m.detail.nextBefore?(m.olderPhase==='loading'?'<small role="status">正在读取更早消息…</small>':btn('managedMailOlder',m.olderPhase==='error'?'重试更早消息':'加载更早消息','sync')):'')+
        (m.detail.messages.length?m.detail.messages.map(a=>'<div class="letter '+(a.by===me.id?'mine':'')+'"><small>'+h(managedMailName(a.by))+' · '+h(time(a.at))+'</small><p class="wrapany">'+h(a.text)+'</p></div>').join(''):'<p class="sub">还没有消息。</p>')+
        '</div><div class="actions space">'+btn('managedMailCompose:'+t.id,m.attempt?'重新确认发送':'回复','sent','primary')+'</div>':
        blank('mail','选择会话','打开会话可以查看最近消息。')
    body=(m.indexPhase==='error'?'<p class="note space" role="status">刷新失败，暂时无法确认是否有新消息。 '+btn('managedMailRefresh','重新读取','sync')+'</p>':'')+
      '<div class="split space"><section class="panel"><h3>会话</h3>'+
      (m.index.threads.length?m.index.threads.map(t=>'<button type="button" class="choice '+(t.id===m.selected?'selected':'')+'" data-a="managedMailThread:'+h(t.id)+'"><b>'+h(managedMailTitle(t))+'</b><small>'+h(time(t.updatedAt))+'</small></button>').join(''):'<p class="sub">还没有会话。</p>')+
      '</section><section class="panel">'+details+'</section></div>'
  }
  $('#view').innerHTML=header+body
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
  }catch(e){
    if(!active())return
    if(e.status===401){logout();return}
    if(e.status===403||e.status===404){
      m.indexPhase='blocked';m.index=null;m.detail=null;m.selected=null;m.detailPhase='idle';m.readRun++
      if(!m.attempt?.busy)m.attempt=null
    }else m.indexPhase='error'
  }finally{if(active())managedMailPaint()}
}
async function openManagedMailThread(id){
  if(!managedMailAvailable()||!isId(id))return
  const m=managedMail,who=me.id,serial=session,run=++m.readRun
  const active=()=>session===serial&&me?.id===who&&managedMail===m&&m.readRun===run&&managedMailAvailable()
  m.selected=id;m.detail=null;m.detailPhase='loading';m.olderPhase='idle'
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
function composeManagedMail(selected){
  if(!managedMailShows()||!managedMail.index)return
  const m=managedMail,who=me.id,serial=session
  const active=()=>session===serial&&me?.id===who&&managedMail===m&&managedMailAvailable()
  if(m.attempt?.busy){toast('这条消息还在发送，请稍等。');return}
  const prior=m.attempt?.payload
  const thread=prior?.thread||(!prior&&m.detail?.thread.id===selected?selected:null)
  const title=thread?'回复新版会话':'写新版消息'
  const people=thread?'':prior?'<p>收件人：'+h(prior.recipients.map(managedMailName).join('、'))+'</p>':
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
      attempt.busy=true
      try{
        const result=await orbitV2Reader.managedSend(attempt.payload)
        if(!active())return
        m.attempt=null
        void refreshManagedMail({paint:false})
        void openManagedMailThread(result.thread)
        toast('消息已发送。')
      }catch(e){
        if(!active())return
        if(e.status===401){logout();return}
        if([400,403,404,409].includes(e.status)){
          m.attempt=null
          if(e.status===403||e.status===404){
            m.detail=null;m.selected=null;m.detailPhase='idle';m.readRun++
            void refreshManagedMail({paint:false})
          }
          throw Error(e.status===403||e.status===404?'未能发送：会话或信箱不可用。':'未能发送：消息请求不符合要求。')
        }
        // Uncertain results must retry the exact same payload and UUID.
        const area=modal.querySelector('textarea[name="managedText"]')
        if(area){area.value=attempt.payload.text;area.readOnly=true}
        for(const input of modal.querySelectorAll('input[name="managedTo"]'))input.disabled=true
        throw Error(e.status===429?'发送太频繁，稍后可重试同一条消息。':'发送结果未确认，请重试同一条消息。')
      }finally{attempt.busy=false}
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
    if(a==='managedMailOlder')await loadOlderManagedMail()
    if(a==='managedMailCompose')composeManagedMail(id)
  }
}
modal.addEventListener('close',()=>{
  if(!modal.open&&modal.querySelector('textarea[name="managedText"]'))modal.replaceChildren()
  managedMailPaint()
})
