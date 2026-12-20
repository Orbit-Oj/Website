const canOpenAdmin=()=>orbitCleanMode&&(me?.role==='admin'||me?.role==='owner')
const canReviewMembers=()=>canOpenAdmin()&&me.role==='owner'&&orbitActiveCaps?.enrollmentAdmin===true
const adminEnrollmentLabels={pending:'待审核',approved:'已加入',rejected:'已驳回',revoked:'已撤销'}
const adminDecisionLabels={approve:'批准加入',reject:'驳回',revoke:'撤销成员资格'}
let adminState=null
function adminViewState(){
  if(!adminState||adminState.session!==session||adminState.who!==me.id||adminState.role!==me.role){
    adminState={session,who:me.id,role:me.role,phase:'idle',items:[],message:'',tab:'pending'}
  }
  return adminState
}
function adminMemberMarkup(s){
  const count=s.items.filter(i=>i.state==='pending').length
  const rows=s.items.filter(i=>s.tab==='history'?['rejected','revoked'].includes(i.state):i.state===s.tab)
  return `<section class="panel admin-section" aria-labelledby="admin-members">
    <div class="bar wrap"><h2 id="admin-members">成员申请</h2>${btn('admin-load','刷新申请','sync')}</div>
    <p class="sub">批准后，对方用同一个 GitHub 账号重新登录即可加入，默认是普通成员。</p>
    <div class="actions" aria-label="申请状态">${[['pending','待审核'+(count?' '+count:'')],['approved','已加入'],['history','处理历史']].map(([key,title])=>`<button type="button" class="btn ${s.tab===key?'tint':'quiet'}" data-a="admin-tab:${key}" aria-pressed="${s.tab===key}">${h(title)}</button>`).join('')}</div>
    <p role="status" class="sub">${h(s.message||({idle:'正在准备…',loading:'正在读取申请…',writing:'正在保存审核结果…',ready:rows.length?'':'此分类暂无申请。',error:'暂时无法读取申请，请刷新重试。'})[s.phase])}</p>
    <ul class="admin-list">${rows.map(i=>`<li class="admin-row"><div><strong>@${h(i.login)}</strong><small>${h(adminEnrollmentLabels[i.state])} · 申请于 ${h(time(i.requestedAt*1000))}</small></div>
    <div class="actions">${['loading','writing','error'].includes(s.phase)?'':(i.state==='pending'?['approve','reject']:i.state==='approved'?['revoke']:[]).map(a=>btn('admin-decision:'+a+':'+i.id,adminDecisionLabels[a],a==='approve'?'ok':'',a==='approve'?'primary':'')).join('')}</div></li>`).join('')}</ul></section>`
}
function adminPage(){
  if(!canOpenAdmin())return
  const s=adminViewState(), rows=pendingBindings()
  $('#view').innerHTML=`<div class="page-head admin-head"><h1>管理后台</h1><p class="sub">集中处理 Orbit OJ 的审核事务。当前身份：${h(roleName[me.role])}</p></div>
    <div class="admin-stack">
    ${ticketsAvailable()?'<section class="panel admin-section"><div class="bar wrap"><h2>工单处理</h2>'+btn('nav:tickets','查看成员工单','edit')+'</div></section>':''}
    ${canReviewMembers()?adminMemberMarkup(s):''}
    ${canManageInvites()?inviteAdminMarkup():''}
    ${canManageMemberPermissions()?memberPermissionsMarkup():''}
    <section class="panel admin-section" aria-labelledby="admin-bindings">
      <div class="bar wrap"><h2 id="admin-bindings">OJ 绑定审核</h2>${orbitV2CanSubmit()?btn('refresh','刷新绑定','sync'):''}</div>
      <p class="sub">核对申请人和原站账号后再通过。管理员不能审核自己的绑定。</p>
      ${orbitV2CanSubmit()?(rows.length?'<ul class="admin-list">'+bindingReviewRows(rows)+'</ul>':'<p class="sub">暂无待审核的 OJ 绑定。</p>'):'<p class="sub">等成员数据加载完成后即可审核。若持续无法加载，请点「同步数据」重试。</p>'}
      ${requestStatusMarkup()}
    </section>
    ${me.role==='owner'&&!canManageMemberPermissions()?'<section class="panel admin-section"><h2>管理人员</h2><ul class="admin-list">'+roster.members.filter(m=>m.role==='admin'||m.role==='owner').map(m=>`<li class="admin-row"><strong>@${h(m.login)}</strong>${pill(roleName[m.role])}</li>`).join('')+'</ul></section>':''}
    </div>`
  if(canManageInvites())queueMicrotask(()=>{if(page==='admin'&&canManageInvites()&&inviteStateFor().phase==='idle')void loadInviteAdmin()})
  if(canManageMemberPermissions())queueMicrotask(()=>{if(page==='admin'&&canManageMemberPermissions()&&memberPermissionsStateFor().phase==='idle')void readMemberPermissions()})
  if(canReviewMembers()&&s.phase==='idle')queueMicrotask(()=>{if(page==='admin'&&canReviewMembers()&&s===adminViewState()&&s.phase==='idle')void adminRead()})
}
async function adminRead(id=null,action=null){
  if(!canReviewMembers())return
  const s=adminViewState(),active=()=>canReviewMembers()&&s===adminViewState(),visible=()=>active()&&page==='admin'
  if(['loading','writing'].includes(s.phase))return
  s.phase=action?'writing':'loading';s.message=''
  if(visible())adminPage()
  let saved=false
  try{
    if(action){await orbitV2Reader.decideEnrollment(id,action);saved=true;if(!active())return}
    const rows=await orbitV2Reader.enrollment()
    if(!active())return
    s.items=rows;s.phase='ready'
    if(action)s.message=({approve:'已批准加入。',reject:'已驳回申请。',revoke:'已撤销成员资格。'})[action]
  }catch(e){
    if(!active())return
    s.phase='error'
    if([401,403].includes(e.status))s.items=[]
    s.message=e.status===401?'登录已失效，请重新登录。':e.status===403?'当前账号无权审核成员申请。':e.status===409?'申请状态已变化，请刷新后查看。':saved?'审核已保存，列表未刷新。请刷新后查看。':action?'暂时无法确认审核结果，请刷新核对。':'暂时无法读取申请，请刷新重试。'
  }finally{if(visible())adminPage()}
}
async function adminAction(a,k){
  if(a.startsWith('admin-invite-'))return inviteAdminAction(a,k)
  if(page!=='admin'||!canReviewMembers())return
  const s=adminViewState()
  if(a==='admin-load')return adminRead()
  if(a==='admin-tab'&&['pending','approved','history'].includes(k)){s.tab=k;s.message='';adminPage();return}
  if(a==='admin-decision'&&s.phase==='ready'){
    const [action,id]=k.split(':'), row=s.items.find(i=>i.id===id)
    const valid=row&&(row.state==='pending'&&['approve','reject'].includes(action)||row.state==='approved'&&action==='revoke')
    if(!valid)return
    dialog('确认成员审核',`<p>${h(adminDecisionLabels[action])} <strong>@${h(row.login)}</strong>？${action==='revoke'?'撤销后该成员将不能继续登录。':''}</p>`,()=>adminRead(id,action),adminDecisionLabels[action])
  }
}

const canManageInvites=()=>canOpenAdmin()&&orbitActiveCaps?.inviteAdmin===true
const inviteStatusLabels={active:'可用',expired:'已到期',exhausted:'名额已满',disabled:'已停用',issuer_inactive:'创建者权限已失效'}
let inviteAdminState=null
function inviteStateFor(){
  if(!inviteAdminState||inviteAdminState.session!==session||inviteAdminState.who!==me?.id||inviteAdminState.role!==me?.role)
    inviteAdminState={session,who:me?.id,role:me?.role,phase:'idle',items:[],message:'',receipt:null}
  return inviteAdminState
}
function inviteAdminMarkup(){
  const s=inviteStateFor()
  return '<section class="panel admin-section" aria-labelledby="admin-invites"><div class="bar wrap"><h2 id="admin-invites">邀请码管理</h2><div class="actions">'+btn('admin-invite-load','刷新','sync')+btn('admin-invite-create','创建邀请码','plus','primary')+'</div></div>'+
    '<p class="sub">有效邀请码可让已验证 GitHub 身份的新用户直接成为普通成员。'+(me.role==='owner'?'站长可管理所有邀请码。':'管理员可管理自己创建的邀请码。')+' 请只分享给你信任的人员。停用不撤销已加入的成员。</p>'+
    '<p class="sub" role="status">'+h(s.message||({idle:'准备读取…',loading:'正在读取邀请码…',writing:'正在保存…',ready:s.items.length?'':'暂无邀请码。',error:'读取失败，请重试。'})[s.phase])+'</p>'+
    '<ul class="admin-list">'+s.items.map(i=>'<li class="admin-row"><div class="grow wrapany"><div class="actions"><strong class="mono">••••'+h(i.hint)+'</strong>'+pill(inviteStatusLabels[i.status],i.status==='active'?'green':'')+'</div><small>使用 '+h(i.used)+' / '+h(i.maxUses)+' · 剩余 '+h(i.remaining)+' 人 · 到期 '+h(time(i.expiresAt*1000))+'</small><small>创建者：'+h(i.createdByLogin?'@'+i.createdByLogin:i.createdBy)+' · '+h(time(i.createdAt*1000))+'</small></div>'+
      (i.status!=='disabled'&&s.phase==='ready'?btn('admin-invite-disable:'+i.id,'停用','lock'):'')+'</li>').join('')+'</ul><small>安全起见，仅在创建时显示完整邀请码；之后只显示末尾 4 个字符。邀请码不会保存在浏览器本地。</small></section>'
}
async function loadInviteAdmin(){
  if(!canManageInvites())return
  const s=inviteStateFor(),active=()=>canManageInvites()&&s===inviteStateFor()
  if(s.phase==='loading'||s.phase==='writing')return
  s.phase='loading';s.message=''
  if(page==='admin')adminPage()
  try{
    const items=await orbitV2Reader.inviteCodes()
    if(!active())return
    s.items=items;s.phase='ready'
  }catch(e){if(active()){s.phase='error';s.message=friendly(e);if([401,403].includes(e.status))s.items=[]}}
  finally{if(active()&&page==='admin')adminPage()}
}
function generatedInviteCode(){return Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('')}
function inviteLocalDate(ms){const date=new Date(ms);return new Date(ms-date.getTimezoneOffset()*60000).toISOString().slice(0,16)}
function createInviteDialog(){
  const s=inviteStateFor()
  dialog('创建邀请码','<label>邀请码<input name="code" minlength="8" maxlength="64" value="'+h(generatedInviteCode())+'" autocomplete="off" required></label><small>8–64 个可打印英文字符（不可含空格），区分大小写。默认随机生成，建议保留随机码。</small>'+
    '<label>邀请人数<input name="maxUses" type="number" min="1" max="500" step="1" value="2" required></label>'+
    '<label>到期时间（本机时区）<input name="expiresAt" type="datetime-local" value="'+h(inviteLocalDate(Date.now()+7*86400000))+'" min="'+h(inviteLocalDate(Date.now()))+'" max="'+h(inviteLocalDate(Date.now()+365*86400000))+'" required></label><small>同一 GitHub 账号只消耗一个名额，已入站成员不会重复占用名额。邀请码不会授予管理员或 GitHub 仓库权限。</small>',
    async d=>{
      check(canManageInvites()&&s===inviteStateFor(),'登录身份已变化，请重新打开管理后台')
      const code=String(d.get('code')||''),maxUses=Number(d.get('maxUses')),expiresAt=Math.floor(new Date(String(d.get('expiresAt'))).getTime()/1000)
      check(/^[!-~]{8,64}$/.test(code),'请输入 8–64 个可打印英文字符，不能含空格')
      check(Number.isInteger(maxUses)&&maxUses>=1&&maxUses<=500,'邀请人数必须为 1–500 的整数')
      check(Number.isSafeInteger(expiresAt)&&expiresAt>Date.now()/1000&&expiresAt<=Date.now()/1000+366*86400,'请选择未来一年内的到期时间')
      const reply=await orbitV2Reader.writeInviteCode(s.who,{op:'create',code,maxUses,expiresAt}).catch(e=>{if(e.status===409)throw Error('邀请码重复，或未停用的邀请码达到数量上限，请刷新核对');throw e})
      if(!canManageInvites()||s!==inviteStateFor())return
      s.receipt=code
      dialog('邀请码已创建','<p>请将邀请码交给受邀用户。关闭后将无法再次查看完整内容。</p><label>邀请码<input id="createdInviteCode" readonly value="'+h(code)+'"></label><p class="sub">邀请人数 '+h(maxUses)+' · 到期 '+h(time(expiresAt*1000))+'</p>'+btn('admin-invite-copy','复制邀请码')+'<p class="sub">用户在登录页选择「使用邀请码加入」。</p>',null)
      void loadInviteAdmin()
      return false
    },'创建邀请码')
}
async function inviteAdminAction(a,k){
  if(page!=='admin'||!canManageInvites())return
  const s=inviteStateFor()
  if(a==='admin-invite-load')return loadInviteAdmin()
  if(a==='admin-invite-create')return createInviteDialog()
  if(a==='admin-invite-copy'){
    if(!s.receipt)return
    try{await navigator.clipboard.writeText(s.receipt);toast('邀请码已复制')}
    catch{$('#createdInviteCode')?.select();toast('请手动复制已选中的邀请码')}
    return
  }
  if(a==='admin-invite-disable'){
    const item=s.items.find(i=>i.id===k)
    if(!item||item.status==='disabled')return
    dialog('停用邀请码','<p>停用末尾为 <strong>'+h(item.hint)+'</strong> 的邀请码？停用后不能再注册，已通过的成员不受影响。</p>',
      async()=>{
        check(canManageInvites()&&s===inviteStateFor(),'登录身份已变化')
        await orbitV2Reader.writeInviteCode(s.who,{op:'disable',id:item.id})
        if(canManageInvites()&&s===inviteStateFor()){toast('邀请码已停用');void loadInviteAdmin()}
      },'停用邀请码')
  }
}
modal.addEventListener('close',()=>{if(inviteAdminState)inviteAdminState.receipt=null})
