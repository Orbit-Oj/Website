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
    ${canManageMemberPermissions()?memberPermissionsMarkup():''}
    <section class="panel admin-section" aria-labelledby="admin-bindings">
      <div class="bar wrap"><h2 id="admin-bindings">OJ 绑定审核</h2>${orbitV2CanSubmit()?btn('refresh','刷新绑定','sync'):''}</div>
      <p class="sub">核对申请人和原站账号后再通过。管理员不能审核自己的绑定。</p>
      ${orbitV2CanSubmit()?(rows.length?'<ul class="admin-list">'+bindingReviewRows(rows)+'</ul>':'<p class="sub">暂无待审核的 OJ 绑定。</p>'):'<p class="sub">等成员数据加载完成后即可审核。若持续无法加载，请点「同步数据」重试。</p>'}
      ${requestStatusMarkup()}
    </section>
    ${me.role==='owner'&&!canManageMemberPermissions()?'<section class="panel admin-section"><h2>管理人员</h2><ul class="admin-list">'+roster.members.filter(m=>m.role==='admin'||m.role==='owner').map(m=>`<li class="admin-row"><strong>@${h(m.login)}</strong>${pill(roleName[m.role])}</li>`).join('')+'</ul></section>':''}
    </div>`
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
