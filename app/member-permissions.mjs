const canManageMemberPermissions=()=>!!(orbitCleanMode&&me?.role==='owner'&&orbitActiveCaps?.memberPermissionsAdmin===true)
const memberPermissionLabels={
  basicAccess:['基本访问','关闭后该成员不能进入新版成员区；公开页面仍可访问。'],
  managedMail:['新版信箱','控制新版信箱，不改变旧加密信箱权限。'],
  discussionPost:['讨论区发帖与回复','关闭后可读，但不能发帖或回复。'],
  postTickets:['发布工单','工单功能启用后，关闭此权限仍可查看自己的工单，但不能新建或补充回复。管理员处理权限独立。']
}
let memberPermissionsState=null
function resetMemberPermissionsUi(){memberPermissionsState=null}
function memberPermissionsStateFor(){
  if(!memberPermissionsState||memberPermissionsState.session!==session||memberPermissionsState.who!==me.id)
    memberPermissionsState={session,who:me.id,phase:'idle',items:[],message:''}
  return memberPermissionsState
}
function memberPermissionList(s){
  const disabled=['loading','writing','error','blocked'].includes(s.phase)
  return `<div class="bar wrap"><h2 id="admin-permissions">成员权限</h2>${s.phase==='writing'?'':btn('adminPermissionsLoad','刷新成员权限','sync')}</div>
  <p class="sub">站点功能权限默认开启。本站管理员身份只在 Orbit OJ 内有效，不会开通 GitHub 组织或仓库权限。</p>
  <p class="sub" role="status">${h(s.message||({idle:'正在准备…',loading:'正在读取成员权限…',writing:'正在保存权限…',ready:s.items.length?'':'暂无可管理成员。',error:'暂时无法读取成员权限，请重试。',blocked:'当前账号无权管理成员权限。'})[s.phase])}</p>
  <ul class="admin-list">${s.items.map(i=>{
    const paused=Object.keys(memberPermissionLabels).filter(key=>!i.permissions[key]).map(key=>memberPermissionLabels[key][0])
    return `<li class="admin-row"><div><strong>@${h(i.login)}</strong><small>${h(roleName[i.role])}${i.specialAdmin?' · 特殊管理员':''} · ${h(paused.length?'已关闭：'+paused.join('、'):'全部基础权限开启')}</small></div>
      <div class="actions">${i.editable?(disabled?'':btn('adminPermissionsEdit:'+i.id,'编辑权限','edit')):pill(i.role==='owner'?'站长不可修改':'现有管理员由原有配置管理')}</div></li>`
  }).join('')}</ul>`
}
function memberPermissionsMarkup(){
  return '<section class="panel admin-section" id="admin-permissions-panel" aria-labelledby="admin-permissions">'+
    memberPermissionList(memberPermissionsStateFor())+'</section>'
}
function paintMemberPermissions(s){
  if(page!=='admin'||!canManageMemberPermissions()||s!==memberPermissionsStateFor())return
  const el=$('#admin-permissions-panel')
  if(el)el.innerHTML=memberPermissionList(s)
}
async function readMemberPermissions({conflict=false}={}){
  if(!canManageMemberPermissions())return
  const s=memberPermissionsStateFor(),active=()=>canManageMemberPermissions()&&s===memberPermissionsStateFor()
  if(!conflict&&['loading','writing'].includes(s.phase))return
  s.phase='loading';s.message=conflict?'设置已被修改，正在读取最新权限…':''
  paintMemberPermissions(s)
  try{
    const rows=await orbitV2Reader.memberPermissions()
    if(!active())return
    s.items=rows;s.phase='ready'
    s.message=conflict?'已刷新最新设置，请重新检查再保存。':''
  }catch(e){
    if(!active())return
    if(e.status===401){logout();return}
    const blocked=e.status===403||e.status===404
    s.phase=blocked?'blocked':'error'
    s.items=[]
    s.message=blocked?'当前账号无权管理成员权限。':conflict?'权限已由其他操作更新，暂时无法刷新。请重试。':''
  }finally{if(active())paintMemberPermissions(s)}
}
function editMemberPermissions(id){
  if(!canManageMemberPermissions())return
  const s=memberPermissionsStateFor(),active=()=>canManageMemberPermissions()&&s===memberPermissionsStateFor()
  const row=s.items.find(i=>i.id===id)
  if(s.phase!=='ready'||!row?.editable||row.role==='owner')return
  const checkbox=(key,label,note,checked)=>`<label class="stack"><span class="flex"><input type="checkbox" name="${h(key)}"${checked?' checked':''}> ${h(label)}</span><small class="sub">${h(note)}</small></label>`
  dialog('编辑成员权限',`<p><strong>@${h(row.login)}</strong> · ${h(roleName[row.role])}</p>
    ${checkbox('specialAdmin','设为特殊管理员','只授予本站管理入口与站内管理能力，不会授予 GitHub 权限；不能管理成员权限。',row.specialAdmin)}
    ${Object.entries(memberPermissionLabels).map(([key,[label,note]])=>checkbox(key,label,note,row.permissions[key])).join('')}`,
    async data=>{
      if(!active()||s.phase!=='ready'||s.items.find(i=>i.id===id)!==row)return
      const permissions={questionBank:true,...Object.fromEntries(Object.keys(memberPermissionLabels).map(key=>[key,data.has(key)]))}
      const specialAdmin=data.has('specialAdmin')
      if(specialAdmin===row.specialAdmin&&Object.keys(permissions).every(k=>permissions[k]===row.permissions[k]))return
      s.phase='writing';s.message='';paintMemberPermissions(s)
      try{
        const saved=await orbitV2Reader.saveMemberPermissions({id,revision:row.revision,specialAdmin,permissions})
        if(!active())return
        s.items=s.items.map(i=>i.id===id?saved:i);s.phase='ready';s.message='成员权限已保存。'
      }catch(e){
        if(!active())return
        if(e.status===401){logout();return}
        if(e.status===409){await readMemberPermissions({conflict:true});return}
        if(e.status===403||e.status===404){
          s.items=[];s.phase='blocked';s.message='权限不足，或该成员已不可修改。请刷新后核对。'
          return
        }
        // Do not allow rewriting an uncertain save using an old revision.
        s.items=[];s.phase='error';s.message='暂时无法确认是否已保存。请先刷新成员权限核对。'
      }finally{if(active())paintMemberPermissions(s)}
    },'保存权限')
}
async function memberPermissionsAction(a,id){
  if(page!=='admin'||!canManageMemberPermissions())return
  if(a==='adminPermissionsLoad')await readMemberPermissions()
  if(a==='adminPermissionsEdit')editMemberPermissions(id)
}
