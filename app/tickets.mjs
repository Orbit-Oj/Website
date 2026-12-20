// Tickets are available only on the D1 OAuth app; never stored in browser storage.
const ticketsAvailable=()=>!!(orbitCleanMode&&me&&orbitActiveCaps?.tickets===true)
const ticketStatusLabels={open:'待处理',processing:'处理中',resolved:'已解决'}
const ticketCategoryLabels={bug:'故障反馈',question:'使用咨询',suggestion:'功能建议',other:'其他'}
let ticketsState=null,ticketBoardMode='public',publicTicketsState=null
function resetTicketsUi(){ticketsState=null;ticketBoardMode='public'}
function publicBoard(){
  return publicTicketsState??={phase:'idle',offset:0,data:null}
}
function publicTicketsPage(){
  const s=publicBoard(),d=s.data
  const content=s.phase==='loading'||s.phase==='idle'?'<p role="status" class="sub">正在加载公开工单…</p>':
    s.phase==='error'?'<p role="alert">公开工单暂时无法读取，请刷新重试。</p>':
    (d.items.length?'<div class="ticket-timeline">'+d.items.map(t=>'<article><div class="bar wrap"><strong>'+h(t.title)+
      '</strong>'+pill(ticketStatusLabels[t.status])+'</div><div class="ticket-text">'+h(t.summary)+'</div></article>').join('')+'</div>':'<p class="sub">目前没有已发布的工单。</p>')+
    '<div class="bar wrap"><small class="sub">第 '+(s.offset/50+1)+' 页</small><div class="actions">'+
    (s.offset>0?btn('ticket-public-prev','上一页','back'):'')+(d.nextOffset!==null?btn('ticket-public-next','下一页','next'):'')+'</div></div>'
  $('#view').innerHTML=stage('公开工单','仅显示站务单独发布的摘要，不公开原工单和回复。',
    btn('ticket-public-refresh','刷新','sync')+(ticketsAvailable()?btn('ticket-private-board','我的工单','lock','primary'):''))+
    '<section class="panel">'+content+'</section>'
  if(s.phase==='idle')queueMicrotask(()=>{if(page==='tickets'&&ticketBoardMode==='public'&&s.phase==='idle')void refreshPublicTickets()})
}
async function refreshPublicTickets(){
  const s=publicBoard()
  if(s.phase==='loading')return
  const paint=()=>{if(page==='tickets'&&ticketBoardMode==='public')publicTicketsPage()}
  s.phase='loading';s.data=null;paint()
  try{s.data=await orbitV2Reader.publicTickets(s.offset);s.phase='ready'}
  catch{s.phase='error'}
  paint()
}
function ticketState(){
  if(!ticketsAvailable())return null
  if(!ticketsState||ticketsState.session!==session||ticketsState.who!==me.id||ticketsState.role!==me.role)
    ticketsState={session,who:me.id,role:me.role,phase:'idle',selected:null,offset:0,data:null,error:''}
  return ticketsState
}
const ticketCurrent=s=>ticketsAvailable()&&s===ticketState()
const ticketPaint=s=>{if(page==='tickets'&&ticketBoardMode==='private'&&ticketCurrent(s))ticketsPage()}
function ticketsPage(){
  if(ticketBoardMode==='public'||!ticketsAvailable()){ticketBoardMode='public';return publicTicketsPage()}
  const s=ticketState()
  if(!s)return
  const d=s.data,busy=s.phase==='loading',list=!s.selected,ready=s.phase==='ready'&&d
  const canPost=ready&&d.canPost,canManage=ready&&d.canManage
  let controls=btn('ticket-public-board','公开工单','back')+btn('ticket-refresh','刷新','sync')
  if(!list)controls=btn('ticket-list','返回列表','back')+controls
  if(list&&canPost)controls+=btn('ticket-new','新建工单','plus','primary')
  let content=''
  if(busy||s.phase==='idle')content='<section class="panel"><p role="status" class="sub">正在加载工单…</p></section>'
  else if(!ready)content='<section class="panel"><p role="alert">'+h(s.error||'工单暂时无法读取，请重试。')+'</p></section>'
  else if(list){
    content='<section class="panel"><div class="bar wrap"><h2>'+ (canManage?'全部工单':'我的工单')+'</h2>'+pill('仅提交者与管理员可见')+'</div>'+
      (!canPost?'<p class="sub">当前账号没有新建工单权限。</p>':'')+
      (d.items.length?'<ul class="admin-list">'+d.items.map(t=>'<li class="admin-row"><div><strong>'+h(t.title)+'</strong><small>'+
        h(ticketCategoryLabels[t.category])+' · '+h(ticketStatusLabels[t.status])+' · @'+h(t.login)+' · '+h(time(t.updatedAt*1000))+
        '</small></div>'+btn('ticket-open:'+t.id,'查看','next')+'</li>').join('')+'</ul>':'<p class="sub">暂无工单。</p>')+
      '<div class="bar wrap"><div class="sub">第 '+(s.offset/50+1)+' 页</div><div class="actions">'+
      (s.offset>0?btn('ticket-prev','上一页','back'):'')+(d.nextOffset!==null?btn('ticket-next','下一页','next'):'')+'</div></div></section>'
  }else{
    const t=d.ticket
    const action=t.revision<200&&t.status!=='resolved'&&(canManage||canPost)?btn('ticket-reply','回复工单','edit','primary'):''
    const statuses=canManage&&t.revision<200?Object.entries(ticketStatusLabels).filter(([k])=>k!==t.status).map(([k,v])=>btn('ticket-status:'+k,k==='open'?'重新打开':'标为'+v)).join(''):''
    content='<section class="panel ticket-detail"><div class="bar wrap"><h2>'+h(t.title)+'</h2>'+pill(ticketStatusLabels[t.status])+
      '</div><p class="sub">'+h(ticketCategoryLabels[t.category])+' · @'+h(t.login)+' · '+h(time(t.createdAt*1000))+
      '</p><p class="sub">工单编号：'+h(t.id)+'</p><div class="actions wrap">'+action+statuses+(canManage?btn('ticket-publication','管理公开摘要','edit'):'')+'</div>'+
      (t.revision>=200?'<p class="sub">此工单已达到处理记录上限，请新建工单继续。</p>':'')+
      '<div class="ticket-timeline">'+d.events.map(e=>'<article><div class="bar wrap"><strong>@'+h(e.login)+'</strong><small class="sub">'+h(time(e.at*1000))+'</small></div>'+
        (e.kind==='status'?'<p class="sub">状态改为：'+h(ticketStatusLabels[e.status])+'</p>':'<div class="ticket-text">'+h(e.text)+'</div>')+
        '</article>').join('')+'</div></section>'
  }
  $('#view').innerHTML='<div class="page-head bar wrap"><div><h1>工单</h1><p class="sub">反馈问题、咨询站务与查看处理进度。</p></div><div class="actions">'+controls+'</div></div>'+content
  if(s.phase==='idle')queueMicrotask(()=>{if(page==='tickets'&&ticketCurrent(s)&&s.phase==='idle')void refreshTickets()})
}
async function refreshTickets(){
  const s=ticketState()
  if(!s||s.phase==='loading')return
  s.phase='loading';s.data=null;s.error='';ticketPaint(s)
  try{
    const result=s.selected?await orbitV2Reader.ticketDetail(s.selected,s.who):await orbitV2Reader.ticketList(s.who,s.offset)
    if(!ticketCurrent(s))return
    s.data=result;s.phase='ready'
  }catch(e){
    if(!ticketCurrent(s))return
    if(e.status===401){logout();return}
    s.phase='error';s.error=e.status===403||e.status===404?'工单不可用或你无权查看该工单。':'读取失败，请检查网络后刷新。'
  }
  ticketPaint(s)
}
async function ticketWriteFromDialog(s,payload){
  if(!ticketCurrent(s)||page!=='tickets')throw Error('当前页面已变更，请重新打开工单。')
  try{
    await orbitV2Reader.ticketWrite(payload)
  }catch(e){
    if(e.status===401){logout();return}
    if(e.status===409){toast('工单状态已变化，请核对最新内容后重新操作。');await refreshTickets();return}
    throw e
  }
  if(!ticketCurrent(s))return
  s.selected=payload.op==='create'?payload.id:payload.ticket
  toast('工单操作已保存')
  await refreshTickets()
}
async function ticketsAction(action,key){
  if(!orbitCleanMode)return
  if(action==='ticket-public-board'){ticketBoardMode='public';publicTicketsPage();return refreshPublicTickets()}
  if(action==='ticket-private-board'&&ticketsAvailable()){ticketBoardMode='private';ticketsPage();return}
  if(ticketBoardMode==='public'){
    if(action==='ticket-public-refresh')return refreshPublicTickets()
    const p=publicBoard()
    if(p.phase==='ready'&&action==='ticket-public-prev'&&p.offset>0){p.offset-=50;return refreshPublicTickets()}
    if(p.phase==='ready'&&action==='ticket-public-next'&&p.data.nextOffset!==null){p.offset=p.data.nextOffset;return refreshPublicTickets()}
    return
  }
  const s=ticketState()
  if(!s)return
  if(action==='ticket-refresh')return refreshTickets()
  if(s.phase==='loading')return
  if(action==='ticket-list'){s.selected=null;return refreshTickets()}
  if(s.phase!=='ready')return
  const d=s.data
  if(action==='ticket-open'&&d.items?.some(x=>x.id===key)){s.selected=key;return refreshTickets()}
  if(action==='ticket-prev'&&s.offset>0){s.offset-=50;return refreshTickets()}
  if(action==='ticket-next'&&d.nextOffset!==null){s.offset=d.nextOffset;return refreshTickets()}
  let previous=null
  // Keep the same operation ID after a transport failure, but not after editing.
  const write=async fields=>{
    const signature=JSON.stringify(fields)
    if(previous?.signature!==signature)previous={signature,payload:{id:uuid(),...fields}}
    return ticketWriteFromDialog(s,previous.payload)
  }
  const validate=text=>check(text.trim()&&new TextEncoder().encode(text.trim()).length<=4096,'请填写有效内容（最多 4096 字节）')
  const body='<label>内容<textarea name="text" required rows="7" maxlength="4096" placeholder="请描述问题和复现步骤，不要填写密码、令牌或其他敏感信息。"></textarea></label>'
  if(action==='ticket-new'&&d.canPost&&!s.selected)
    return dialog('新建工单','<label>标题<input name="title" required maxlength="120"></label><label>类别<select name="category">'+options(Object.entries(ticketCategoryLabels),'bug')+'</select></label>'+body+
      '<p class="sub">内容将由站务管理员处理，仅你和管理员可读。</p>',async form=>{
      const title=String(form.get('title')).trim(),text=String(form.get('text')).trim()
      check(title&&new TextEncoder().encode(title).length<=360,'请填写有效标题');validate(text)
      await write({op:'create',title,category:String(form.get('category')),text})
    },'提交工单')
  if(!d.ticket||s.selected!==d.ticket.id)return
  const t=d.ticket
  if(action==='ticket-publication'&&d.canManage){
    const current=await orbitV2Reader.ticketPublication(t.id)
    if(!ticketCurrent(s)||page!=='tickets'||s.selected!==t.id||ticketBoardMode!=='private')return
    return dialog('管理公开摘要',`<p class="note">此处单独撰写能公开给访客的摘要。不要复制私人工单、回复、成员身份、附件、链接或凭证。原工单始终保密。</p>
      <label>公开标题<input name="title" maxlength="120" value="${h(current.title??'')}"></label>
      <label>公开摘要<textarea name="summary" maxlength="3072" rows="6">${h(current.summary??'')}</textarea></label>
      <label>公开状态<select name="status">${options(Object.entries(ticketStatusLabels),current.status??'open')}</select></label>
      <label>操作<select name="intent"><option value="publish">保存并公开给访客</option>${current.publicId?'<option value="withdraw">撤下公开摘要</option>':''}</select></label>
      <label class="flex"><input type="checkbox" name="confirm" required> 我确认所选操作及公开范围</label>`,async form=>{
      if(!ticketCurrent(s)||s.selected!==t.id)throw Error('工单已变更，请重新打开。')
      const op=form.get('intent'),payload={op,ticket:t.id,revision:current.revision}
      if(op==='publish'){
        payload.title=String(form.get('title')).trim();payload.summary=String(form.get('summary')).trim();payload.status=String(form.get('status'))
        check(payload.title&&payload.summary&&new TextEncoder().encode(payload.title).length<=360&&new TextEncoder().encode(payload.summary).length<=3072,'请填写有效公开标题和摘要。')
      }else check(op==='withdraw'&&current.publicId,'未找到已发布的摘要。')
      await orbitV2Reader.ticketPublication(t.id,payload)
      publicTicketsState=null
      toast(op==='withdraw'?'已撤下公开摘要。':'已发布摘要，原工单仍保密。')
    },'确认操作')
  }
  if(t.revision>=200)return
  if(action==='ticket-reply'&&t.status!=='resolved'&&(d.canManage||d.canPost))
    return dialog('回复工单',body,async form=>{const text=String(form.get('text')).trim();validate(text);await write({op:'reply',ticket:t.id,revision:t.revision,text})},'发送回复')
  if(action==='ticket-status'&&d.canManage&&Object.hasOwn(ticketStatusLabels,key)&&key!==t.status)
    return dialog('更新工单状态','<p>将此工单状态改为「'+h(ticketStatusLabels[key])+'」？</p>',()=>write({op:'status',ticket:t.id,revision:t.revision,status:key}),'确认更新')
}
