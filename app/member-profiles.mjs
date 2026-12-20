// Public member data is never persisted in the browser. Own settings and
// intentional progress changes are synchronized only under the current identity.
const memberProfileFields=[['bio','个人简介'],['favorites','收藏题目'],['problemStats','题目数据'],['bindings','已审核的 OJ 绑定']]
const memberProfilesAvailable=()=>!!(orbitCleanMode&&me&&orbitActiveCaps?.memberProfiles===true)
let ownMemberProfile,memberProfileView,memberProfileId='',memberReturnPage='forum',memberFavoritePage=1,profileApplying=false
function resetMemberProfiles(){
  ownMemberProfile=null;memberProfileView=null;memberProfileId='';memberReturnPage='forum';memberFavoritePage=1
}
function publicProfileTask(id){
  const item=itemOf(id)
  if(item)return !item.personalOnly
  // Existing local progress may refer to a public catalog item not loaded in
  // weak-network mode. Never share unrecognized local-only task identifiers.
  return /^(?:[PBO]\d+|CF\d+[A-Z0-9]+|YBTB?\d+|ACW\d+|[A-Za-z0-9]+(?:_[A-Za-z0-9]+)+)$/i.test(id)
}
function ownProfileState(){
  if(!ownMemberProfile||ownMemberProfile.actor!==me?.id)ownMemberProfile={actor:me?.id,phase:'idle',profile:null,work:null}
  return ownMemberProfile
}
function ownProfileActive(s){return memberProfilesAvailable()&&ownMemberProfile===s&&me.id===s.actor}
function profileOutbox(){
  const raw=local('profileOutbox',[])
  return Array.isArray(raw)?raw.filter(x=>x&&['favorites','markedDone'].includes(x.kind)&&typeof x.id==='string'&&typeof x.enabled==='boolean'&&publicProfileTask(x.id)):[]
}
function writeProfileOutbox(changes){
  try{localStorage.setItem(storeKey('profileOutbox'),JSON.stringify(changes));return true}
  catch{return false}
}
const profileChangeKey=c=>c.kind+'\0'+c.id.toLowerCase()
function queueMemberProgress(key,value){
  if(profileApplying||!memberProfilesAvailable()||!/^fav\.|^done\./.test(key))return
  const id=key.slice(key.indexOf('.')+1)
  if(!publicProfileTask(id))return
  const change={kind:key.startsWith('fav.')?'favorites':'markedDone',id,enabled:!!value}
  const pending=new Map(profileOutbox().map(c=>[profileChangeKey(c),c]))
  pending.set(profileChangeKey(change),change)
  if(!writeProfileOutbox([...pending.values()])){toast('收藏或完成进度仅保存在本机，云端同步队列无法保存');return}
  void syncOwnMemberProfile()
}
function applyOwnProfileProgress(profile){
  const pending=new Map(profileOutbox().map(c=>[profileChangeKey(c),c]))
  profileApplying=true
  try{
    for(const [kind,prefix] of [['favorites','fav.'],['markedDone','done.']]){
      const cloud=new Map(profile[kind].map(id=>[id.toLowerCase(),id]))
      for(const key of [...progressKeys]){
        if(!key.startsWith(prefix))continue
        const id=key.slice(prefix.length)
        if(publicProfileTask(id)&&!cloud.has(id.toLowerCase())&&!pending.has(profileChangeKey({kind,id})))save(key,false)
      }
      for(const id of cloud.values())if(!pending.has(profileChangeKey({kind,id}))&&!local(prefix+id))save(prefix+id,true)
    }
  }finally{profileApplying=false}
}
function paintOwnProfile(){if(page==='user'&&!modal.open)profilePage()}
async function syncOwnMemberProfile({retry=false}={}){
  if(!memberProfilesAvailable())return
  const s=ownProfileState()
  if(s.work)return s.work
  const initial=!s.profile||retry
  const work=(async()=>{
    try{
      if(initial){
        s.phase='loading'
        const result=await orbitV2Reader.ownMemberProfileData(s.actor)
        if(!ownProfileActive(s))return
        s.profile=result.profile
        if(!local('profileCloudMigrated',false)){
          // First migration is additive. A device with no progress must never
          // overwrite the account's existing favorites or completed tasks.
          const latest=new Map(profileOutbox().map(c=>[profileChangeKey(c),c]))
          for(const key of progressKeys){
            if(!/^fav\.|^done\./.test(key))continue
            const id=key.slice(key.indexOf('.')+1),kind=key.startsWith('fav.')?'favorites':'markedDone'
            if(!publicProfileTask(id))continue
            const q={kind,id,enabled:true}
            if(!latest.has(profileChangeKey(q))&&!s.profile[kind].some(x=>x.toLowerCase()===id.toLowerCase()))latest.set(profileChangeKey(q),q)
          }
          if(!writeProfileOutbox([...latest.values()]))throw Error('无法保存云端同步队列')
          if(!save('profileCloudMigrated',true))throw Error('无法保存同步状态')
        }
        applyOwnProfileProgress(s.profile)
        s.phase='ready'
        paintOwnProfile()
      }
      while(ownProfileActive(s)){
        const changes=profileOutbox().slice(0,200)
        if(!changes.length)break
        const reply=await orbitV2Reader.saveMemberProfile(s.actor,{op:'progress',changes})
        if(!ownProfileActive(s))return
        const sent=new Map(changes.map(c=>[profileChangeKey(c),c.enabled]))
        // A click during the network request wins over the older sent value.
        if(!writeProfileOutbox(profileOutbox().filter(c=>sent.get(profileChangeKey(c))!==c.enabled)))throw Error('无法保存同步状态')
        s.profile=reply.profile
        applyOwnProfileProgress(s.profile)
      }
      if(ownProfileActive(s)){
        s.phase='ready';s.error=''
        if(page==='saved'&&!modal.open)catalog()
        if(page==='user'&&profileTab==='overview'&&!modal.open)profilePage()
      }
    }catch(e){
      if(!ownProfileActive(s))return
      s.phase='error';s.error=friendly(e)
      if(page==='user'&&!modal.open)profilePage()
      else toast('主页进度同步失败，已保留本机修改，可在个人中心重试')
    }
  })()
  s.work=work
  try{await work}finally{if(s.work===work)s.work=null}
}
function ownProfileStatus(){
  if(!memberProfilesAvailable())return ''
  const s=ownProfileState()
  if(s.phase==='error')return '<p class="note space">主页同步未完成：'+h(s.error)+' '+btn('memberProfileRetry','重试同步','sync')+'</p>'
  if(!s.profile||s.phase==='loading')return '<small class="space" role="status">正在加载云端个人简介和隐私设置…</small>'
  return ''
}
async function changeOwnMemberProfile(update){
  check(memberProfilesAvailable(),'请先登录新版 Orbit OJ')
  const s=ownProfileState()
  if(s.work)await s.work
  if(!ownProfileActive(s))return false
  const reply=await orbitV2Reader.saveMemberProfile(s.actor,update)
  if(!ownProfileActive(s))return false
  s.profile=reply.profile;s.phase='ready'
  applyOwnProfileProgress(s.profile)
  if(page==='user')profilePage()
  return true
}
function editMemberBio(){
  if(!me)return login()
  if(!memberProfilesAvailable())return toast('当前站点尚未启用公开主页')
  const s=ownProfileState()
  if(!s.profile||s.phase==='loading')return toast('请先加载云端个人简介')
  dialog('编辑个人简介','<label>个人简介<textarea name="bio" maxlength="200" rows="4" placeholder="介绍一下自己">'+h(s.profile.bio)+'</textarea></label><small>最多 200 字符。简介向已登录成员展示，可在隐私设置中对其他成员隐藏；站长仍可查看。请勿填写密码、手机号等私密信息。</small>',
    async data=>{if(await changeOwnMemberProfile({op:'bio',bio:String(data.get('bio')||'')}))toast('个人简介已保存')},'保存简介')
}
function privacyMemberPanel(el){
  if(!me){el.innerHTML=blank('lock','登录后管理隐私','主页展示选项随 Orbit OJ 账号保存。',btn('login','登录账号','user','primary'));return}
  if(!memberProfilesAvailable()){el.innerHTML=blank('lock','云端隐私设置暂不可用','此版本尚未开通成员主页。');return}
  const s=ownProfileState()
  if(!s.profile||s.phase==='loading'){el.innerHTML='<section class="panel">'+ownProfileStatus()+'</section>';return}
  el.innerHTML='<form class="panel stack narrow" id="memberPrivacy"><h2>主页展示设置</h2><p class="sub">控制其他已登录成员能在你的主页看到什么。默认全部展示；取消勾选后，普通成员与管理员将无法查看对应主页数据；站长仍可出于站务管理查看。GitHub 用户名、头像和成员身份始终可见。</p>'+
    memberProfileFields.map(([key,title])=>'<label class="flex profile-privacy-choice"><input type="checkbox" name="'+h(key)+'" '+(s.profile.visibility[key]?'checked':'')+'> '+h(title)+'</label>').join('')+
    '<small>代码草稿、未审核绑定、登录凭据始终不会在主页分享。此设置不影响已独立公开的讨论或评测记录。</small><div class="warn" role="alert"></div><div class="actions"><button type="submit" class="btn primary">保存隐私设置</button>'+btn('memberProfile:'+me.id,'查看公开主页','eye')+'</div>'+ownProfileStatus()+'</form>'
  $('#memberPrivacy').onsubmit=async event=>{
    event.preventDefault()
    const f=event.currentTarget,b=f.querySelector('[type=submit]'),d=new FormData(f)
    b.disabled=true
    try{if(await changeOwnMemberProfile({op:'privacy',visibility:Object.fromEntries(memberProfileFields.map(([k])=>[k,d.has(k)]))}))toast('隐私设置已保存')}
    catch(e){if(f.isConnected)showError(f.querySelector('.warn'),e);else toast(friendly(e))}
    finally{b.disabled=false}
  }
}
function discussionAuthor(id){
  const name=label(id),contents='<span class="avatar"><span aria-hidden="true">'+h(Array.from(name)[0]||'?')+'</span>'+githubAvatarImage(id,true)+'</span><b>'+h(name)+'</b>'
  return memberProfilesAvailable()&&roster.members.some(x=>x.id===id)?
    '<button type="button" class="member-author flex" data-a="memberProfile:'+h(id)+'" title="查看 '+h(name)+' 的主页">'+contents+'</button>':
    '<span class="member-author flex">'+contents+'</span>'
}
function openMemberProfile(id){
  if(!memberProfilesAvailable()||!roster.members.some(x=>x.id===id))return toast('此成员主页暂不可用')
  if(page!=='member')memberReturnPage=page==='task'?'forum':page
  memberProfileId=id;memberProfileView=null;memberFavoritePage=1
  go('member')
}
async function loadMemberProfileView(){
  const id=memberProfileId,serial=session,actor=me?.id,v={id,phase:'loading'}
  memberProfileView=v
  const active=()=>page==='member'&&memberProfileView===v&&session===serial&&me?.id===actor&&memberProfilesAvailable()
  try{
    if(id===actor)await syncOwnMemberProfile()
    if(!active())return
    const data=await orbitV2Reader.memberProfile(id)
    if(!active())return
    v.data=data;v.phase='ready'
  }catch(e){if(active()){v.phase='error';v.error=friendly(e)}}
  finally{if(active()&&!modal.open)memberProfilePage()}
}
function memberProfilePage(){
  const el=$('#view'),id=memberProfileId
  const back='<button class="link flex back" data-a="memberBack">'+ico('back')+' 返回</button>'
  if(!memberProfilesAvailable()||!id){el.innerHTML=back+blank('user','成员主页暂不可用','请先登录新版 Orbit OJ。');return}
  if(!memberProfileView||memberProfileView.id!==id){
    el.innerHTML=back+'<p class="note" role="status">正在读取成员主页…</p>'
    void loadMemberProfileView();return
  }
  const v=memberProfileView
  if(v.phase!=='ready'){el.innerHTML=back+(v.phase==='loading'?'<p class="note" role="status">正在读取成员主页…</p>':blank('user','暂时无法查看此成员主页',v.error||'该成员可能已退出小组。',btn('memberProfileReload','重试','sync')));return}
  const p=v.data,m=p.member,own=m.id===me.id
  const stats=p.stats
  const fav=p.favorites
  const hidden=Array.isArray(p.hiddenFields)?p.hiddenFields:[]
  const hiddenBadge=key=>p.ownerInspection&&hidden.includes(key)?pill('成员已隐藏',''):''
  const size=20,count=Array.isArray(fav)?Math.ceil(fav.length/size):0
  memberFavoritePage=Math.max(1,Math.min(memberFavoritePage,count||1))
  const start=(memberFavoritePage-1)*size
  const favRows=Array.isArray(fav)?fav.slice(start,start+size).map((id,i)=>taskLine(id,start+i,false,false)).join(''):''
  el.innerHTML=back+stage(own?'我的公开主页':'成员主页','',own?btn('memberPrivacyOpen','隐私设置','lock'):managedMailAvailable()?btn('memberMessage:'+m.id,'发私信','mail','primary'):'')+
    (p.ownerInspection&&hidden.length?'<p class="note space">站长管理视图：'+h(memberProfileFields.filter(([k])=>hidden.includes(k)).map(([,label])=>label).join('、'))+' 已被成员设为隐藏，其他成员不可见。</p>':'')+
    '<section class="panel"><div class="flex member-profile-header"><span class="avatar big-avatar"><span aria-hidden="true">'+h(Array.from(m.login)[0]||'?')+'</span>'+githubAvatarImage(m.id)+'</span><div class="grow"><h2 class="wrapany">'+h(m.login)+'</h2><small>@'+h(m.login)+' · '+h(roleName[m.role])+'</small>'+
      (Object.hasOwn(p,'bio')?'<p class="member-bio">'+h(p.bio||'暂未填写个人简介')+'</p>'+hiddenBadge('bio'):'')+'</div></div></section>'+
    (stats?'<section class="panel space">'+heading('题目数据',hiddenBadge('problemStats'))+'<div class="member-stats">'+[['完成题目',stats.completed],['通过题目',stats.accepted],['评测记录',stats.submissions]].map(([t,n])=>'<div><strong>'+h(n)+'</strong><small>'+h(t)+'</small></div>').join('')+'</div>'+
      (stats.platforms.length?'<div class="space">'+stats.platforms.map(x=>'<div class="bar line-stats"><span>'+h(platName[x.oj]||x.oj)+'</span><b>'+h(x.accepted)+' 道通过</b></div>').join('')+'</div>':'')+'<small>完成题目含自记完成和已同步的原站通过题目；未同步的外站记录不计入。</small></section>':'')+
    (Array.isArray(fav)?'<section class="panel space">'+heading('收藏题目',pill(fav.length+' 道')+hiddenBadge('favorites'))+(favRows||'<p class="sub">暂无收藏。</p>')+
      (count>1?'<div class="bar space">'+btn('memberFavoritePage:'+(memberFavoritePage-1),'上一页','back',memberFavoritePage===1?'quiet':'')+'<small>'+memberFavoritePage+' / '+count+'</small>'+btn('memberFavoritePage:'+(memberFavoritePage+1),'下一页','next',memberFavoritePage===count?'quiet':'')+'</div>':'')+'</section>':'')+
    (Array.isArray(p.bindings)?'<section class="panel space">'+heading('已绑定 OJ',hiddenBadge('bindings'))+(p.bindings.map(x=>'<div class="bar item"><span>'+h(bindingName(x.oj))+'</span><b>'+h(x.handle)+'</b></div>').join('')||'<p class="sub">暂无已审核的绑定。</p>')+'</section>':'')+
    (!Object.hasOwn(p,'bio')&&!stats&&!Array.isArray(fav)&&!Array.isArray(p.bindings)?'<p class="note space">此成员未展示其他主页资料。</p>':'')
}
async function messageMember(id){
  check(me&&id!==me.id&&roster.members.some(x=>x.id===id),'此收件人不可用')
  if(!managedMailAvailable())return toast('当前账号尚未开通可发送的新版信箱')
  const actor=me.id,serial=session
  await refreshManagedMail({paint:false})
  if(page!=='member'||memberProfileId!==id||session!==serial||me?.id!==actor||!managedMailAvailable())return
  check(managedMail.indexPhase==='ready'&&managedMail.index?.recipients.some(x=>x.id===id),'此成员暂不能接收私信，请稍后重试')
  check(!managedMail.attempt,'请先处理上一条尚未确认的消息')
  const prior=managedMail.index.threads.find(t=>t.participantIds.length===2&&t.participantIds.includes(id))
  managedMail.pane='new';go('mail')
  if(prior)await openManagedMailThread(prior.id)
  else composeManagedMail(null,id)
}
