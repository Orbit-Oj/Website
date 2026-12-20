// Named, same-origin reads for the Opt-in OAuth deployment. No generic GitHub
// route, browser-held GitHub token, or legacy PAT is accepted by this module.
import {check,empty,isId} from './core.mjs'
import {inflateCatalog} from './catalog.mjs'
import {normalizeProblem} from './github.mjs'

const orbitV2MailId=/^[1-9]\d{0,18}$/
const orbitV2MailThread=/^[dg]-[a-f0-9-]{3,48}$/
const orbitV2MailOps=new Set(['key','send','read'])
const orbitV2MailPath='/api/oj/mail'
const orbitManagedMailPath='/api/oj/managed-mail'
const orbitV2FilePath=/^(catalog\/(?:at|cf|lg|ybt)-\d+\.json\.gz|catalog\/text\/(?:at|cf|lg|ybt)-[a-f0-9]{2}\.json\.gz|problems\/(?:ccf|papers)\/[a-zA-Z0-9_-]+\.pdf)$/
const orbitV2SubmissionOps=new Set(['record','bind','review','unlink','sync','topic','reply','lockTopic'])
const orbitMemberPermissionRoute='/api/oj/member-permissions'
const orbitMemberPermissionFields=['basicAccess','questionBank','managedMail','discussionPost','postTickets']
const orbitV2Role=role=>['member','admin','owner'].includes(role)
const orbitV2Plain=record=>record!==null&&typeof record==='object'&&!Array.isArray(record)

function orbitV2Identity(value,withLinks=false){
  check(orbitV2Plain(value),'无法验证新版登录身份')
  const {id,login,role}=value
  check(typeof id==='string'&&/^[1-9]\d{0,30}$/.test(id)&&typeof login==='string'&&/^[\w-]{1,39}$/.test(login)&&orbitV2Role(role),'无法验证新版登录身份')
  if(!withLinks)return {id,login,role}
  const links={}
  for(const name of ['cf','at','lg','ybt']){
    const valueForPlatform=value.links?.[name]
    if(typeof valueForPlatform==='string'||valueForPlatform===null)links[name]=valueForPlatform
  }
  return {id,login,role,links}
}

export function createOrbitV2Reader({enabled=false,pageUrl,fetchImpl=globalThis.fetch}={}){
  if(enabled!==true)return null
  let page
  try{page=new URL(pageUrl)}catch{throw new Error('新版登录试用必须从 HTTPS 站点打开')}
  check(page.protocol==='https:'&&!page.username&&!page.password,'新版登录试用必须从 HTTPS 站点打开')
  const origin=page.origin
  const cleanApp=page.pathname==='/app'
  // Match a small, audited list of booleans; client flags never grant API access.
  const openBankPermissions=permissions=>({...Object.fromEntries(orbitMemberPermissionFields.map(k=>[k,permissions[k]])),questionBank:true})
  const readCapabilities=(info,me)=>{
    const caps={submissionsWrite:info?.submissionsWrite===true}
    for(const key of ['mailPreview','luoguPracticeImport','cfPracticeImport','atResults','ybtResults','bindingProof','enrollmentAdmin','managedMail','discussionWrite','memberPermissionsAdmin','tickets','memberProfiles','inviteAdmin']){
      if(info?.[key]===true&&(!['enrollmentAdmin','memberPermissionsAdmin'].includes(key)||me.role==='owner')&&(key!=='inviteAdmin'||['admin','owner'].includes(me.role)))caps[key]=true
    }
    if(orbitV2Plain(info?.permissions)&&orbitMemberPermissionFields.every(k=>typeof info.permissions[k]==='boolean'))
      caps.permissions=openBankPermissions(info.permissions)
    return caps
  }
  const get=async(path,{binary=false,logout=false,writeBody}={})=>{
    const url=new URL(path,origin)
    check(url.origin===origin,'新版登录只支持同源访问')
    const response=await fetchImpl(url,{
      method:logout||writeBody?'POST':'GET',credentials:'same-origin',cache:'no-store',redirect:'error',
      referrerPolicy:'no-referrer',signal:AbortSignal.timeout(path===orbitV2MailPath&&writeBody?45000:
        cleanApp&&!writeBody&&path==='/api/oj/profile'?9000:
        cleanApp&&!writeBody&&[orbitV2MailPath,'/api/oj/records','/api/me'].includes(path)?12000:21000),
      headers:{Accept:binary?'application/octet-stream':'application/json',...(writeBody?{'Content-Type':'application/json'}:{})},
      ...(writeBody?{body:JSON.stringify(writeBody)}:{})
    })
    if(!response.ok){
      const error=Error(({401:'尚未登录新版 Orbit OJ',403:'此账号没有新版 Orbit OJ 的访问权限',404:'新版 Orbit OJ 接口尚未就绪',413:'本次操作的数据过大',422:'新版 Orbit OJ 没有接受此操作，请核对权限和当前状态',429:'操作过于频繁，请稍后重试'})[response.status]||'新版 Orbit OJ 服务暂时不可用')
      error.status=response.status
      if(path==='/api/oj/ybt-results'&&response.status===502){
        const body=await response.json().catch(()=>null)
        if(body?.error==='filter_mismatch')error.message='一本通未保留本人筛选或返回他人记录，已停止以防误导入。'
        else error.message='一本通公开记录页暂不可读取，已停止。'
      }
      throw error
    }
    if(logout){check(response.status===204,'新版 Orbit OJ 未确认退出');return}
    if(binary)return response.arrayBuffer()
    return response.json()
  }
  const catalog=()=>get('/api/oj/catalog')
  const catalogFile=path=>{
    check(typeof path==='string'&&path.length<=180&&orbitV2FilePath.test(path),'不支持读取此题库文件')
    return get('/api/oj/catalog-file/'+path,{binary:true})
  }
  let lazyPrivate={manifest:null,parts:new Map()}
  const resetLazyCatalog=()=>{lazyPrivate={manifest:null,parts:new Map()}}
  async function lookupProblem(id,oj){
    if(typeof id!=='string'||!['at','cf','lg','ybt'].includes(oj))return null
    const state=lazyPrivate
    state.manifest??=catalog().catch(e=>{state.manifest=null;throw e})
    const listing=await state.manifest
    check(Array.isArray(listing?.items),'题库清单格式无效')
    const direct=listing.items.find(x=>x?.id===id&&x.oj===oj)
    if(direct)return normalizeProblem(direct)
    if(listing.version!==2)return null
    check(Array.isArray(listing.parts)&&listing.parts.length<=64,'题库清单格式无效')
    let candidates=state.parts.get(oj)
    if(!candidates){
      const parts=listing.parts.filter(p=>new RegExp('^catalog/'+oj+'-\\d+\\.json\\.gz$').test(p.file))
      // Only fetch this judge's catalog metadata, never other judges or statement packs.
      candidates=inflateCatalog({version:2,items:[],parts,count:parts.reduce((sum,p)=>sum+p.count,0)},catalogFile)
        .then(result=>new Map(result.items.map(x=>[x.id,x])))
        .catch(e=>{state.parts.delete(oj);state.manifest=null;throw e})
      state.parts.set(oj,candidates)
    }
    return (await candidates).get(id)??null
  }
  const profile=async()=>{
    const result=await get('/api/oj/profile')
    const me=orbitV2Identity(result?.me,true),rows=result.roster?.members
    check(Array.isArray(rows),'新版 Orbit OJ 未返回成员信息')
    const members=rows.map(row=>orbitV2Identity(row))
    const mine=members.find(member=>member.id===me.id)
    check(mine?.login===me.login&&mine.role===me.role&&new Set(members.map(x=>x.id)).size===members.length,'无法验证新版登录身份')
    return {me,roster:{members},...(orbitV2Plain(result.capabilities)?{capabilities:readCapabilities(result.capabilities,me)}:{})}
  }
  const memberProfile=async id=>get('/api/oj/member-profile?id='+encodeURIComponent(id))
  const ownMemberProfileData=async actor=>{
    const value=await get('/api/oj/member-profile?self='+encodeURIComponent(actor))
    check(value?.memberId===actor&&orbitV2Plain(value.profile),'登录身份已变化，请重新登录')
    return value
  }
  const saveMemberProfile=async (actor,update)=>{
    const value=await get('/api/oj/member-profile',{writeBody:{...update,actor}})
    check(value?.memberId===actor&&orbitV2Plain(value.profile),'登录身份已变化，请重新登录')
    return value
  }
  const records=async()=>{
    const value=await get('/api/oj/records'),result=empty('Submissions')
    check(orbitV2Plain(value)&&orbitV2Plain(value.records),'新版 Orbit OJ 未返回评测记录')
    for(const field of ['sync','bindings','events','topics','practice']){
      if(orbitV2Plain(value[field]))result[field]=value[field]
    }
    // Code download is intentionally unavailable in this read-only scope.
    result.records=Object.fromEntries(Object.entries(value.records).map(([id,row])=>{
      check(orbitV2Plain(row),'新版 Orbit OJ 返回了无效评测记录')
      const {source,code,...metadata}=row
      return [id,metadata]
    }))
    return result
  }
  const capabilities=async me=>{
    let info
    try{info=await get('/api/me')}catch(e){
      if(e.status===404)return {submissionsWrite:false}
      throw e
    }
    const match=info?.login===me.login&&info.role===me.role
    return readCapabilities(match?info:null,me)
  }
  const ticketPath='/api/oj/tickets'
  const ticketStatus=['open','processing','resolved'],ticketCategories=['bug','question','suggestion','other']
  const ticketTime=t=>Number.isSafeInteger(t)&&t>0&&t<1e11
  const ticketText=(s,n)=>typeof s==='string'&&s.trim()&&new TextEncoder().encode(s).length<=n
  const ticketLogin=s=>typeof s==='string'&&/^[\w-]{1,39}$/.test(s)
  const ticketRow=(r,who,admin)=>{
    check(isId(r?.id)&&orbitV2MailId.test(r.author)&&ticketLogin(r.login)&&(admin||r.author===who)&&
      ticketText(r.title,360)&&ticketCategories.includes(r.category)&&ticketStatus.includes(r.status)&&
      Number.isSafeInteger(r.revision)&&r.revision>=1&&r.revision<=200&&ticketTime(r.createdAt)&&ticketTime(r.updatedAt),'工单数据格式无效')
    return r
  }
  const ticketCaps=r=>{
    check(typeof r?.canManage==='boolean'&&typeof r.canPost==='boolean','工单权限格式无效')
    return {canManage:r.canManage,canPost:r.canPost}
  }
  const ticketList=async(who,offset=0)=>{
    check(orbitV2MailId.test(who)&&Number.isSafeInteger(offset)&&offset>=0&&offset<=100000,'工单列表请求无效')
    const r=await get(ticketPath+(offset?'?offset='+offset:'')),caps=ticketCaps(r)
    check(Array.isArray(r.items)&&r.items.length<=50&&(r.nextOffset===null||r.nextOffset===offset+50),'工单列表格式无效')
    return {...caps,items:r.items.map(row=>ticketRow(row,who,caps.canManage)),nextOffset:r.nextOffset}
  }
  const ticketDetail=async(id,who)=>{
    check(isId(id)&&orbitV2MailId.test(who),'工单编号无效')
    const r=await get(ticketPath+'?ticket='+encodeURIComponent(id)),caps=ticketCaps(r),ticket=ticketRow(r.ticket,who,caps.canManage)
    check(ticket.id===id&&Array.isArray(r.events)&&r.events.length===ticket.revision&&r.events.every(e=>
      isId(e?.id)&&orbitV2MailId.test(e.by)&&ticketLogin(e.login)&&ticketTime(e.at)&&
      (e.kind==='status'?ticketStatus.includes(e.status)&&e.text===null:['create','reply'].includes(e.kind)&&ticketText(e.text,4096)&&e.status===null)),'工单详情格式无效')
    return {...caps,ticket,events:r.events}
  }
  const publicationStatus=(r,staff=false)=>{
    check(r&&typeof r==='object'&&(staff||isId(r.id))&&ticketText(r.title,360)&&ticketText(r.summary,3072)&&ticketStatus.includes(r.status),'公开工单格式无效')
  }
  const publicTickets=async(offset=0)=>{
    check(Number.isSafeInteger(offset)&&offset>=0&&offset<=100000)
    const url=new URL('/api/oj/public-tickets'+(offset?'?offset='+offset:''),origin)
    const res=await fetchImpl(url,{credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',
      headers:{Accept:'application/json'},signal:AbortSignal.timeout(12000)})
    check(res.ok,'暂时无法查看公开工单')
    const r=await res.json()
    check(Array.isArray(r?.items)&&r.items.length<=50&&(r.nextOffset===null||r.nextOffset===offset+50),'公开工单格式无效')
    return {items:r.items.map(v=>{publicationStatus(v);return {id:v.id,title:v.title,summary:v.summary,status:v.status}}),nextOffset:r.nextOffset}
  }
  const ticketPublication=async(id,payload)=>{
    check(isId(id))
    const path='/api/oj/ticket-publication'
    const r=await (payload?get(path,{writeBody:payload}):get(path+'?ticket='+encodeURIComponent(id)))
    const v=r?.publication
    check(v&&Number.isSafeInteger(v.revision)&&v.revision>=0,'公开摘要格式无效')
    if(v.publicId!==null){check(isId(v.publicId));publicationStatus(v,true)}
    else check(v.title===null&&v.summary===null&&v.status===null)
    return v
  }
  const ticketWrite=async(payload)=>{
    check(isId(payload?.id)&&['create','reply','status'].includes(payload.op),'工单请求无效')
    const r=await get(ticketPath,{writeBody:payload})
    check(r?.id===payload.id&&r.ticket===(payload.op==='create'?payload.id:payload.ticket),'未收到有效工单操作回执')
    return r
  }
  const memberPermissionFields=permissions=>orbitV2Plain(permissions)&&
    orbitMemberPermissionFields.every(k=>typeof permissions[k]==='boolean')
  const memberPermissionRow=row=>{
    const identity=orbitV2Identity(row)
    check(typeof row.editable==='boolean'&&Number.isSafeInteger(row.revision)&&row.revision>=0&&
      typeof row.specialAdmin==='boolean'&&memberPermissionFields(row.permissions),'成员权限格式无效')
    return {...identity,editable:row.editable&&identity.role!=='owner',revision:row.revision,specialAdmin:row.specialAdmin,
      permissions:openBankPermissions(row.permissions)}
  }
  const memberPermissions=async()=>{
    const result=await get(orbitMemberPermissionRoute)
    check(Array.isArray(result?.items)&&result.items.length<=2000,'无法读取成员权限')
    const rows=result.items.map(memberPermissionRow)
    check(new Set(rows.map(i=>i.id)).size===rows.length,'成员权限列表重复')
    return rows
  }
  const saveMemberPermissions=async payload=>{
    const {id,revision,specialAdmin,permissions}=payload
    check(typeof id==='string'&&orbitV2MailId.test(id)&&Number.isSafeInteger(revision)&&revision>=0&&
      typeof specialAdmin==='boolean'&&memberPermissionFields(permissions),'成员权限请求无效')
    const allowed=openBankPermissions(permissions)
    const row=memberPermissionRow(await get(orbitMemberPermissionRoute,{writeBody:{id,revision,specialAdmin,permissions:allowed}}))
    check(row.id===id&&row.revision>revision,'未收到最新权限版本，请刷新核对')
    return row
  }
  const inviteCodes=async()=>{
    const r=await get('/api/oj/invite-codes')
    check(Array.isArray(r?.items)&&r.items.length<=1000,'无法读取邀请码列表')
    return r.items.filter(i=>isId(i?.id)&&typeof i.hint==='string'&&i.hint.length===4&&Number.isSafeInteger(i.used)&&Number.isSafeInteger(i.maxUses)&&Number.isSafeInteger(i.remaining)&&Number.isSafeInteger(i.expiresAt)&&Number.isSafeInteger(i.createdAt)&&['active','expired','exhausted','disabled','issuer_inactive'].includes(i.status))
  }
  const writeInviteCode=async(actor,update)=>{
    check(/^[1-9]\d{0,15}$/.test(actor)&&['create','disable'].includes(update?.op),'邀请码请求无效')
    const reply=await get('/api/oj/invite-codes',{writeBody:{...update,actor}})
    check(isId(reply?.id),'邀请码操作未确认')
    return reply
  }
  const enrollment=async()=>{
    const result=await get('/api/oj/enrollment')
    check(Array.isArray(result?.items)&&result.items.length<=750,'无法读取成员申请')
    return result.items.filter(x=>typeof x?.id==='string'&&/^[1-9]\d{0,15}$/.test(x.id)&&typeof x.login==='string'&&/^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/.test(x.login)&&
      ['pending','approved','rejected','revoked'].includes(x.state)&&Number.isSafeInteger(x.requestedAt)&&x.requestedAt>0)
  }
  const decideEnrollment=async(id,action)=>{
    const state=({approve:'approved',reject:'rejected',revoke:'revoked'})[action]
    check(typeof id==='string'&&/^[1-9]\d{0,15}$/.test(id)&&['approve','reject','revoke'].includes(action),'无效的成员申请操作')
    const result=await get('/api/oj/enrollment',{writeBody:{id,action}})
    check(result?.id===id&&result.state===state,'未收到有效审核回执，请刷新核对')
    return result
  }
  const importLuoguPractice=async id=>{
    check(isId(id),'无效的导入编号')
    const result=await get('/api/oj/luogu-practice',{writeBody:{id}})
    check(typeof result?.summary==='string'&&result.summary.length<=300,'未收到导入回执')
    return result.summary
  }
  const bindingProof=async(ticket,manual=false)=>{
    check(isId(ticket),'无效的绑定申请')
    const result=await get('/api/oj/binding-proof',{writeBody:manual?{ticket,action:'manual'}:{ticket}})
    check(manual?result?.requested===true:typeof result?.matched==='boolean'&&typeof result.bound==='boolean'&&(!result.bound||result.matched),'未收到校验结果')
    return result
  }
  const atcoderResult=async q=>{
    check(isId(q?.id)&&typeof q.task==='string'&&typeof q.contest==='string'&&Number.isSafeInteger(q.since),'无效的 AtCoder 同步请求')
    const result=await get('/api/oj/atcoder-results',{writeBody:q})
    check(typeof result?.summary==='string'&&result.summary.length<=300&&Number.isSafeInteger(result.count)&&result.count>=0&&result.count<=20&&typeof result.pending==='boolean','未收到有效同步回执')
    return result
  }
  const ybtResult=async q=>{
    check(isId(q?.id)&&Number.isSafeInteger(q.cursor)&&q.cursor>=0&&q.cursor<=19980&&q.cursor%20===0&&/^Uid[1-9]\d{0,14}$/.test(q.handle)&&Array.isArray(q.rows)&&q.rows.length<=20&&q.rows.every(r=>r?.uid===q.handle)&&(q.next===null||q.next===q.cursor+20),'无效的一本通同步请求')
    const result=await get('/api/oj/ybt-results',{writeBody:q})
    check(typeof result?.summary==='string'&&result.summary.length<=300&&Number.isSafeInteger(result.count)&&result.count>=0&&result.count<=20&&
      (result.next===null||result.next===q.cursor+20)&&/^[a-f0-9]{64}$/.test(result.pageFingerprint??''),'未收到有效同步回执')
    return result
  }
  const archiveSource=async key=>{
    check(typeof key==='string'&&key.startsWith('orbit-')&&isId(key.slice(6)),'无效的归档编号')
    const value=await get('/api/oj/archives/'+key.slice(6))
    check(typeof value?.code==='string'&&value.code.length<=30000,'归档源码不可用')
    return value.code
  }
  const submit=async request=>{
    check(orbitV2Plain(request)&&Object.keys(request).length===3&&isId(request.id)&&orbitV2SubmissionOps.has(request.op)&&orbitV2Plain(request.p),'新版 Orbit OJ 不支持此操作')
    if(request.op==='sync')check(request.p.oj==='cf'&&Number.isSafeInteger(request.p.cursor)&&request.p.cursor>=0&&request.p.cursor<=181,'只支持有效的 Codeforces 导入页')
    const result=await get('/api/oj/submissions',{writeBody:request})
    check(typeof result?.summary==='string'&&result.summary.length>0&&result.summary.length<=300,'未收到有效操作回执，请先刷新核对')
    return result.summary
  }
  const mailIndex=async who=>{
    check(typeof who==='string'&&orbitV2MailId.test(who),'无法验证信箱身份')
    const value=await get(orbitV2MailPath)
    check(orbitV2Plain(value?.keys)&&orbitV2Plain(value.threads)&&orbitV2Plain(value.done),'新版 Orbit OJ 未返回信箱')
    // Additional display guard: the scoped server still enforces the real authorization.
    const keys=Object.fromEntries(Object.entries(value.keys).filter(([id,pub])=>orbitV2MailId.test(id)&&typeof pub==='string'&&pub.length<=800))
    const threads={}
    for(const [thread,t] of Object.entries(value.threads)){
      if(!orbitV2MailThread.test(thread)||!Array.isArray(t?.ids)||!t.ids.includes(who)||
         t.ids.length<2||t.ids.length>16||new Set(t.ids).size!==t.ids.length||
         !t.ids.every(id=>typeof id==='string'&&orbitV2MailId.test(id))||!Array.isArray(t.messages)||!t.messages.length)continue
      const messages=[]
      for(const row of t.messages){
        if(!isId(row?.id)||!t.ids.includes(row.by)||!Number.isSafeInteger(row.seq)||row.seq<1||typeof row.at!=='string'||!Number.isFinite(Date.parse(row.at)))continue
        messages.push({id:row.id,by:row.by,at:row.at,seq:row.seq})
      }
      if(!messages.length)continue
      const read=Object.fromEntries(t.ids.flatMap(id=>Number.isSafeInteger(t.read?.[id])?[[id,t.read[id]]]:[]))
      threads[thread]={ids:t.ids,read,messages}
    }
    const done=Object.fromEntries(Object.entries(value.done).filter(([id,r])=>isId(id)&&typeof r?.summary==='string'&&r.summary.length<=300).map(([id,r])=>[id,{summary:r.summary}]))
    return {keys,threads,done}
  }
  const managedStamp=x=>typeof x==='string'&&x.length<=40&&Number.isFinite(Date.parse(x))
  const managedParticipants=ids=>Array.isArray(ids)&&ids.length>=2&&ids.length<=8&&
    ids.every(x=>typeof x==='string'&&orbitV2MailId.test(x))&&new Set(ids).size===ids.length
  const managedThread=(t,who)=>{
    check(isId(t?.id)&&managedParticipants(t.participantIds)&&t.participantIds.includes(who)&&managedStamp(t.updatedAt),'信箱会话格式无效')
    return {id:t.id,participantIds:[...t.participantIds],updatedAt:t.updatedAt}
  }
  const managedTextSize=text=>typeof text==='string'&&text.trim()&&new TextEncoder().encode(text).length<=4096
  const managedIndex=async who=>{
    const value=await get(orbitManagedMailPath)
    check(Array.isArray(value?.threads)&&value.threads.length<=200&&Array.isArray(value.recipients),'信箱索引格式无效')
    const recipients=value.recipients.map(r=>{
      check(typeof r?.id==='string'&&r.id!==who&&orbitV2MailId.test(r.id)&&typeof r.login==='string'&&/^[\w-]{1,39}$/.test(r.login),'信箱收件人格式无效')
      return {id:r.id,login:r.login}
    })
    return {threads:value.threads.map(t=>managedThread(t,who)),recipients}
  }
  const managedCursor=x=>typeof x==='string'&&/^[1-9]\d{0,15}$/.test(x)
  const managedRead=async (id,who,before=null)=>{
    check(isId(id)&&(before===null||managedCursor(before)),'信箱会话编号无效')
    const value=await get(orbitManagedMailPath+'?thread='+encodeURIComponent(id)+(before?'&before='+before:''))
    const thread=managedThread(value?.thread,who),nextBefore=value.nextBefore??null
    check(thread.id===id&&Array.isArray(value.messages)&&value.messages.length<=100&&
      (nextBefore===null||managedCursor(nextBefore)&&(!before||Number(nextBefore)<Number(before))),'信箱消息格式无效')
    return {thread,nextBefore,messages:value.messages.map(m=>{
      check(isId(m?.id)&&thread.participantIds.includes(m.by)&&managedStamp(m.at)&&managedTextSize(m.text),'信箱消息格式无效')
      return {id:m.id,by:m.by,at:m.at,text:m.text}
    })}
  }
  const managedSend=async payload=>{
    const {id,text,thread,recipients}=payload
    check(isId(id)&&managedTextSize(text)&&(
      isId(thread)&&recipients===undefined||
      thread===undefined&&Array.isArray(recipients)&&recipients.length>=1&&recipients.length<=7&&
        recipients.every(x=>typeof x==='string'&&orbitV2MailId.test(x))&&new Set(recipients).size===recipients.length
    ),'消息须在 4096 字节内，收件人最多 7 位')
    const value=await get(orbitManagedMailPath,{writeBody:isId(thread)?{id,thread,text}:{id,recipients,text}})
    check(value?.id===id&&isId(value.thread)&&(!thread||value.thread===thread),'未收到有效投递回执')
    return {id,thread:value.thread}
  }
  const mailLetter=async (thread,id,who)=>{
    check(typeof thread==='string'&&orbitV2MailThread.test(thread)&&isId(id)&&typeof who==='string'&&orbitV2MailId.test(who),'不支持读取此联调信件')
    const value=await get(orbitV2MailPath+'/letters/'+thread+'/'+id)
    const wrap=value?.wrapped?.[who]
    check(typeof value?.iv==='string'&&value.iv.length<=24&&typeof value.body==='string'&&value.body.length<=24000&&typeof wrap==='string'&&wrap.length<=360,'联调信件不可用')
    return {iv:value.iv,body:value.body,wrapped:{[who]:wrap}}
  }
  const mailWrite=async request=>{
    const exact=(value,fields)=>orbitV2Plain(value)&&Object.keys(value).length===fields.length&&fields.every(key=>Object.hasOwn(value,key))
    check(exact(request,['id','op','p'])&&isId(request.id)&&orbitV2MailOps.has(request.op),'联调信箱不支持此操作')
    const {p,op}=request,fail='无效的联调信箱数据'
    const encoded=(x,n)=>typeof x==='string'&&x.length>0&&x.length<=n&&/^[A-Za-z0-9+/]+={0,2}$/.test(x)
    if(op==='key')check(exact(p,['pub'])&&encoded(p.pub,800),fail)
    else if(op==='read')check(exact(p,['thread','seq'])&&typeof p.thread==='string'&&orbitV2MailThread.test(p.thread)&&Number.isSafeInteger(p.seq)&&p.seq>0,fail)
    else {
      check(exact(p,['thread','ids','box'])&&typeof p.thread==='string'&&orbitV2MailThread.test(p.thread)&&Array.isArray(p.ids)&&
        p.ids.length>=2&&p.ids.length<=16&&p.ids.every(id=>typeof id==='string'&&orbitV2MailId.test(id))&&
        exact(p.box,['body','wrapped','iv'])&&encoded(p.box.body,24000)&&encoded(p.box.iv,24)&&
        exact(p.box.wrapped,p.ids)&&p.ids.every(id=>encoded(p.box.wrapped[id],360)),fail)
    }
    const value=await get(orbitV2MailPath,{writeBody:request})
    check(typeof value?.summary==='string'&&value.summary.length>0&&value.summary.length<=300,'未收到有效操作回执，请先刷新核对')
    return value.summary
  }
  const loadWorkspace=async (previous,knownProfile)=>{
    const {me,roster,capabilities:profileCaps}=knownProfile??await profile()
    const [submissions,enabledCaps]=await Promise.all([records(),profileCaps??capabilities(me)])
    return {me,roster,records:submissions,mail:empty('Mail'),mailAccess:false,bank:previous,checks:[],capabilities:enabledCaps}
  }
  const loadCatalog=async previous=>inflateCatalog(await catalog(),catalogFile,previous)
  const loadWorkspaceMail=async view=>view.capabilities.mailPreview===true?
    mailIndex(view.me.id).catch(error=>{if(error.status===401)throw error;return null}):null
  return Object.freeze({
    authStart:new URL('/auth/start',origin).href,
    logout:()=>get('/auth/logout',{logout:true}),
    profile,capabilities,memberProfile,ownMemberProfileData,saveMemberProfile,ticketList,ticketDetail,ticketWrite,publicTickets,ticketPublication,catalog,catalogFile,lookupProblem,resetLazyCatalog,records,submit,memberPermissions,saveMemberPermissions,inviteCodes,writeInviteCode,enrollment,decideEnrollment,archiveSource,importLuoguPractice,atcoderResult,ybtResult,bindingProof,mailIndex,mailLetter,mailWrite,managedIndex,managedRead,managedSend,
    loadWorkspace,loadCatalog,loadWorkspaceMail,
    async load(previous,{skipCatalog=false}={}){
      const workspace=await loadWorkspace(previous)
      const [bank,mail]=await Promise.all([skipCatalog?previous:loadCatalog(previous),loadWorkspaceMail(workspace)])
      return {...workspace,bank,mail:mail??workspace.mail,mailAccess:mail!==null}
    }
  })
}
