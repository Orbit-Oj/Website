// Orbit OJ domain rules. Shared by the browser and the private repository workers.
// Never accept a role or a sender identity from the request body.
export function check(value, reason='请求格式错误') {
  if (!value) throw new Error(reason)
}
export const enc = new TextEncoder()
export const dec = new TextDecoder('utf-8',{fatal:true})
export function b64(raw) {
  let s=''
  const a=new Uint8Array(raw)
  for(let i=0;i<a.length;i+=4096) s+=String.fromCharCode(...a.subarray(i,i+4096))
  return btoa(s)
}
export const bytes=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0))
export async function hash(s) {
  const d=await crypto.subtle.digest('SHA-256',typeof s==='string'?enc.encode(s):s)
  return Array.from(new Uint8Array(d),n=>n.toString(16).padStart(2,'0')).join('')
}
export function member(list,id) {
  const found=list.members.filter(m=>m.id===id)
  check(found.length===1 && /^[1-9]\d{0,18}$/.test(id) && ['owner','admin','member'].includes(found[0].role),'尚未受邀或资格已撤销')
  return found[0]
}
export const elevated=m=>m.role==='owner'||m.role==='admin'
export const uuid=()=>crypto.randomUUID()
export const request=(op,p,id=uuid())=>({id,op,p})
export function packet(req) {
  const serialized='orbit.v1.'+b64(enc.encode(JSON.stringify(req)))
  check(serialized.length<=60000,'请求过大，请缩短内容或分批导入')
  return serialized
}
export function unpack(s) {
  check(typeof s==='string' && s.length<=60000 && s.startsWith('orbit.v1.'))
  return JSON.parse(dec.decode(bytes(s.slice(9))))
}
export function strict(obj,fields) {
  check(obj && Object.getPrototypeOf(obj)===Object.prototype && Object.keys(obj).every(k=>fields.includes(k)))
}
export const isId=s=>typeof s==='string'&&/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/.test(s)
export function field(s,n=100) {
  check(typeof s==='string'&&s.trim().length && s.length<=n && !s.includes('\0'),'文本为空或过长')
  return s
}
const boundPlatforms=['cf','at','lg','ybt']
export function validHandle(oj,h) {
  if(oj==='ybt'){
    const match=typeof h==='string'&&/^(?:uid)?([1-9]\d{0,14})$/i.exec(h.trim())
    check(match,'一本通 UID 格式无效，示例：Uid123456')
    return 'Uid'+match[1]
  }
  check(typeof h==='string' && (oj==='cf'?/^[\w.-]{1,32}$/:oj==='at'?/^[A-Za-z0-9_]{1,32}$/:oj==='lg'?/^[1-9]\d{0,14}$/:/^$/).test(h) && ['cf','at','lg'].includes(oj),'平台或用户标识无效')
  return h
}
export const platName={cf:'Codeforces',at:'AtCoder',lg:'洛谷',ybt:'一本通',acw:'AcWing',orbit:'Orbit'}
export function resultLink(oj,contest,rid) {
  if (oj==='cf') return 'https://codeforces.com/contest/'+contest+'/submission/'+rid
  if (oj==='at') return 'https://atcoder.jp/contests/'+contest+'/submissions/'+rid
  if (oj==='ybt') return null // No verified direct YBT permalink for an individual run.
  return 'https://www.luogu.com.cn/record/'+rid
}
function ybtDecimal(value,maxDigits){
  check(typeof value==='string'||Number.isSafeInteger(value),'一本通运行编号或题号无效')
  const digits=String(value)
  check(/^[1-9]\d*$/.test(digits)&&digits.length<=maxDigits,'一本通运行编号或题号无效')
  return digits
}
function normalizeYbt(handle,row){
  strict(row,['rid','task','result','language','time','score','points'])
  const rid=ybtDecimal(row.rid,18)
  const task='YBT'+ybtDecimal(typeof row.task==='string'?row.task.replace(/^ybt/i,''):row.task,10)
  const ts=typeof row.time==='string'&&/^(\d{4})-(\d{2})-(\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:(?:0\d|1[0-3]):[0-5]\d|14:00))$/.exec(row.time)
  const time=new Date(row.time)
  check(ts&&Number.isFinite(+time)&&+ts[1]>=2000&&+ts[2]>=1&&+ts[2]<=12&&+ts[3]>=1&&
    +ts[3]<=new Date(Date.UTC(+ts[1],+ts[2],0)).getUTCDate(),'一本通提交时间需为带时区的有效时间')
  check(row.score==null||Number.isFinite(row.score)&&row.score>=0&&row.score<=100,'一本通分数无效')
  let result=field(row.result,64).trim()
  if(/^(?:通过(?:\s*100\s*分)?|accepted|ac)$/i.test(result))result='AC'
  if(result==='编译错误')result='CE'
  check(result!=='AC'||row.score==null||row.score===100,'一本通分数与判定不匹配')
  const points=row.points
  if(points!==undefined){
    check(Array.isArray(points)&&points.length<=100,'一本通测试点格式无效')
    const indices=new Set()
    for(const point of points){
      strict(point,['index','result','memoryKb','timeMs'])
      check(Number.isSafeInteger(point.index)&&point.index>=1&&point.index<=999&&!indices.has(point.index))
      indices.add(point.index)
      check(['答案正确','答案错误','时间超限','运行错误','内存超限','输出超限','格式错误','系统错误','编译错误','未通过','通过','时间限制超出','内存限制超出','等待评测','评测中','部分正确'].includes(point.result))
      for(const value of [point.memoryKb,point.timeMs])check(value===null||Number.isSafeInteger(value)&&value>=0&&value<=999999999)
    }
  }
  return {key:'ybt-'+rid,oj:'ybt',handle:validHandle('ybt',handle),task,language:field(row.language,100),result,
    url:null,time:time.toISOString(),score:row.score??null,visibility:'unknown',...(points?.length?{points}:{})}
}
// Normalized historical data never accepts source code.
export function normalize(oj,handle,row) {
  if(oj==='ybt')return normalizeYbt(handle,row)
  strict(row,['rid','task','contest','result','language','time','visibility','score'])
  const rid=String(row.rid), contest=String(row.contest??'')
  check(/^[1-9]\d{0,17}$/.test(rid)&& (oj==='lg'||(oj==='cf'?/^\d{1,12}$/:/^[\w-]{1,70}$/).test(contest)))
  const task=field(row.task,100)
  check(/^[a-zA-Z0-9_\-:.]+$/.test(task))
  const time=new Date(row.time)
  check(typeof row.time==='string'&&Number.isFinite(+time))
  check(row.score==null||Number.isFinite(row.score))
  return {key:oj+'-'+rid,oj,handle,task,language:field(row.language,100),result:field(row.result,64),
    url:resultLink(oj,contest,rid),time:time.toISOString(),score:row.score??null,
    visibility:['hidden','origin'].includes(row.visibility)?row.visibility:'unknown'}
}
export const empty=scope=>scope==='Mail'?{keys:{},threads:{},done:{}}:{records:{},done:{},sync:{}}
export function validateSource(code) {
  field(code,30000)
  check(!/github_pat_|gh[pousr]_[A-Za-z0-9]{20,}|-----BEGIN .*PRIVATE KEY-----/.test(code),'请移除疑似凭证')
  return code
}
export function inboxEntry(t,user) {
  return t.messages.filter(m=>m.by!==user&&m.seq>(t.read[user]||0)).length
}
export function channel(ids,id) {
  return ids.length===2?'d-'+[...ids].sort().join('-'):'g-'+id
}
export const rsa={name:'RSA-OAEP',hash:'SHA-256'}
export async function publicKey(pub) {
  const k=await crypto.subtle.importKey('spki',bytes(field(pub,800)),rsa,true,['encrypt'])
  check(k.algorithm.modulusLength===2048 && b64(await crypto.subtle.exportKey('spki',k))===pub,'无效公钥')
  return k
}
export async function applyRequest({scope,roster,state,actor,req,now,fetchRows,allowYbtSync=false}) {
  const user=member(roster,actor)
  strict(req,['id','op','p'])
  const {id,op,p}=req
  check(isId(id))
  const digest=await hash(JSON.stringify([actor,req]))
  const old=state.done[id]
  if(old){ check(old.digest===digest,'重复请求号冲突'); return {duplicate:true,summary:old.summary} }
  const s=structuredClone(state), files={}
  let summary='已保存'
  if(op==='probe'){
    strict(p,[])
    check(user.role==='owner'&&['Mail','Submissions'].includes(scope),'仅站长可发起写入自检')
    summary='写入自检通过，未生成提交或信件'
  }else if(scope==='Submissions'){
    if(op==='record') {
      strict(p,['task','language','code'])
      const key='orbit-'+id
      const code=validateSource(p.code)
      const row={key,oj:'orbit',by:actor,handle:user.login,task:field(p.task,96),language:field(p.language,80),
        result:'已归档',visibility:'group',rev:1,time:now,source:'code/'+id+'.txt'}
      s.records[key]=row
      files[row.source]=code
      summary='已归档，未发往原站评测'
    } else if(op==='edit'){
      check(elevated(user),'只有管理员或站长能修改记录')
      strict(p,['key','rev','result','note','code','score'])
      check(typeof p.key==='string'&&Object.hasOwn(s.records,p.key),'没有此记录')
      const row=s.records[p.key]
      check(row.rev===p.rev,'记录已更新，请刷新后再修改')
      row.result=field(p.result,48); row.note=field(p.note,200)
      if(p.code!==undefined){check(row.oj==='orbit','外站受限源码不可归档');files[row.source]=validateSource(p.code)}
      if(p.score!==undefined){check(p.score===null||Number.isFinite(p.score));row.score=p.score}
      row.rev++;row.correctedBy=actor;row.updated=now
      summary='管理员修订已归档'
    } else if(op==='practiceList'){
      strict(p,['oj','passed','attempted'])
      check(p.oj==='lg'&&linksFor(user,s).lg,'请先绑定本人洛谷账号')
      for(const rows of [p.passed,p.attempted])check(Array.isArray(rows)&&rows.length<=10000&&rows.every(id=>typeof id==='string'&&/^[PB]\d+$/.test(id)),'题号列表不合法')
      s.practice??={}
      s.practice[actor+':lg']={handle:linksFor(user,s).lg,passed:[...new Set(p.passed)],attempted:[...new Set(p.attempted)],at:now,origin:'self-file'}
      summary='本人练习列表已保存（自报）'
    } else if(op==='ownImport'){
      strict(p,['oj','rows'])
      check(['lg','ybt'].includes(p.oj)&&Array.isArray(p.rows)&&p.rows.length>0&&p.rows.length<=500,'仅本人授权文件')
      const handle=validHandle(p.oj,linksFor(user,s)[p.oj])
      let added=0
      for(const row of p.rows){
        const entry=normalize(p.oj,handle,row)
        if(Object.hasOwn(s.records,entry.key))continue
        s.records[entry.key]={...entry,origin:'self-file',rev:1,archivedBy:actor}
        added++
      }
      summary='本人导入 '+added+' 条待核验记录；已有记录未修改'
    } else if(op==='import'||op==='sync'){
      if(op==='import')check(elevated(user),'仅管理员或站长可以导入指定用户')
      strict(p,op==='import'?['oj','handle','rows','cursor']:['oj','cursor'])
      const oj=p.oj
      if(oj==='ybt')check(op==='sync'&&allowYbtSync==='session'&&typeof fetchRows==='function'||op==='import'&&Array.isArray(p.rows)&&p.rows.length>0&&p.cursor==null,
        '一本通只支持本人公开记录同步或管理员授权文件导入')
      const handle=validHandle(oj,op==='sync'?linksFor(user,s)[oj]:p.handle)
      if(oj==='ybt'){
        const matches=roster.members.filter(m=>linksFor(m,s).ybt===handle)
        check(matches.length===1,'一本通 UID 尚未唯一绑定到受邀成员')
        member(roster,matches[0].id)
      }
      const cursor=p.cursor??0
      check(Number.isSafeInteger(cursor)&&cursor>=0&&cursor<=4102444800)
      const result=p.rows===undefined?await fetchRows(oj,handle,cursor):{rows:p.rows,next:null}
      check(Array.isArray(result.rows)&& result.rows.length<=500)
      let added=0,changed=0,kept=0
      for(const row of result.rows){
        const entry=normalize(oj,handle,row)
        const sessionYbt=oj==='ybt'&&op==='sync'&&allowYbtSync==='session'
        if(sessionYbt)entry.key='ybt-'+actor+'-'+row.rid
        const prior=s.records[entry.key]
        const origin=sessionYbt?'ybt-session':p.rows===undefined?'query':'file'
        if(prior){
          if(prior.correctedBy||prior.handle.toLowerCase()!==handle.toLowerCase()||
            prior.origin==='query'&&origin==='file'||oj==='ybt'&&op==='sync'&&prior.archivedBy!==actor){kept++;continue}
          if(oj==='ybt'&&!entry.points&&prior.points&&prior.result===entry.result&&prior.score===entry.score)entry.points=prior.points
          if(prior.result===entry.result && prior.score===entry.score && prior.visibility===entry.visibility && prior.origin===origin && (oj!=='ybt'||JSON.stringify(prior.points)===JSON.stringify(entry.points)))continue
          changed++
        } else added++
        s.records[entry.key]={...entry,origin,rev:(prior?.rev??0)+1,archivedBy:actor}
      }
      const slot=oj+':'+handle.toLowerCase()
      s.sync[slot]={at:now,handle,oj,next:result.next??null,count:result.rows.length}
      summary='新增 '+added+' 条，更新 '+changed+' 条，保留 '+kept+' 条'+(result.next!=null?'，还有下一批':'')
    } else summary=applyCommunity(s,roster,user,req,now)
  } else if(scope==='Mail'){
    if(op==='key'){
      strict(p,['pub'])
      await publicKey(p.pub)
      check(!s.keys[actor]||s.keys[actor]===p.pub,'不可覆盖已登记的密钥')
      check(!Object.entries(s.keys).some(([k,v])=>k!==actor&&v===p.pub),'不能复用其他成员的公钥')
      s.keys[actor]=p.pub
      summary='公钥已登记'
    }else if(op==='send'||op==='read'){
      const name=p.thread
      check(typeof name==='string'&&/^[dg]-[a-f0-9-]{3,48}$/.test(name))
      let t=s.threads[name]
      if(op==='send'){
        strict(p,['thread','ids','box'])
        check(Array.isArray(p.ids)&&p.ids.length>=2&&p.ids.length<=16)
        const ids=[...new Set(p.ids)].sort()
        check(JSON.stringify(ids)===JSON.stringify(p.ids)&&ids.includes(actor))
        for(const who of ids){
          check(typeof who==='string')
          member(roster,who)
          check(s.keys[who],'成员尚未开通信箱')
        }
        if(!t){
          check(name===channel(ids,id))
          t=s.threads[name]={ids,messages:[],read:{}}
        }
        check(JSON.stringify(t.ids)===JSON.stringify(ids),'会话成员不匹配')
        strict(p.box,['iv','wrapped','body'])
        const box=p.box
        strict(box.wrapped,ids)
        for(const who of ids)check(bytes(field(box.wrapped[who],360)).length===256)
        check(bytes(field(box.iv,24)).length===12 && bytes(field(box.body,24000)).length>=17)
        t.messages.push({id,by:actor,at:now,seq:t.messages.length+1})
        files['mail/letters/'+id+'.json']=JSON.stringify(box)
        summary='信件已投递'
      }else{
        strict(p,['thread','seq'])
        check(t&&t.ids.includes(actor),'无权读取此会话')
        check(Number.isSafeInteger(p.seq)&&p.seq>0&&p.seq<=t.messages.length)
        t.read[actor]=Math.max(t.read[actor]||0,p.seq)
        summary='已读进度已同步'
      }
      for(const who of t.ids){
        const peer=t.ids.length===2?t.ids.find(x=>x!==who):name
        files['mail/users/'+who+'/'+peer+'/index.json']=JSON.stringify({thread:name,read:t.read[who]||0,
          unread:inboxEntry(t,who),letters:t.messages.map(m=>m.id)})
      }
    }else throw Error('未知信箱操作')
  }else throw Error('未知目标库')
  s.done[id]={digest,actor,at:now,op,summary}
  files['data/state.json']=JSON.stringify(s)
  files['audit/'+id+'.json']=JSON.stringify({actor,op,at:now,digest,record:op==='edit'?p.key:undefined,summary})
  return {state:s,files,summary}
}

// Approved links take effect in the same commit as the review. Legacy links can be unlinked.
export function linksFor(user,state){
  const links={...user.links}
  // YBT has no grandfathered entries: only a current review can activate a UID.
  delete links.ybt
  for(const oj of boundPlatforms){
    const b=state.bindings?.[user.id+':'+oj]
    if(b)links[oj]=b.status==='approved'&&(oj!=='ybt'||b.ownershipVerified===true)?b.handle:null
  }
  return links
}
function ensureFree(oj,handle,actor,state,roster){
  for(const other of roster.members){
    if(other.id===actor)continue
    const saved=linksFor(other,state)[oj]
    check(!saved||saved.toLowerCase()!==handle.toLowerCase(),'该账号已绑定其他成员')
  }
}
// A stale retry is safe only while the same reviewer and decision remain current.
function bindingReviewTarget(state,roster,user,p){
  strict(p,['ticket','accept','ownershipConfirmed'])
  check(elevated(user)&&isId(p.ticket)&&typeof p.accept==='boolean','无权审核')
  const b=Object.values(state.bindings||{}).find(x=>x.id===p.ticket)
  const status=p.accept?'approved':'rejected'
  const repeat=b?.status===status&&b.reviewer===user.id
  check(repeat||b?.status==='pending','请求已处理或撤回')
  check(b.by!==user.id||user.role==='owner','管理员不能自审')
  member(roster,b.by)
  if(p.accept){
    if(b.oj==='ybt')check(p.ownershipConfirmed===true&&(!repeat||b.ownershipVerified===true),'请核验一本通账号归属后再通过')
    ensureFree(b.oj,b.handle,b.by,state,roster)
  }
  return {b,status,repeat}
}
function topicText(value,max){
  const t=field(value,max).trim()
  check(!/github_pat_|gh[pousr]_[A-Za-z0-9]{20,}|-----BEGIN .*PRIVATE KEY-----/.test(t),'内容包含疑似凭证')
  return t
}
export const sections=['题目讨论','算法交流','训练组队','站务反馈']
function applyCommunity(s,roster,user,req,now){
  const {p,id,op}=req,actor=user.id
  s.bindings??={};s.topics??={};s.events??={}
  if(op==='bind'){
    strict(p,['oj','handle'])
    const handle=validHandle(p.oj,p.handle)
    check(!/^\.+$/.test(handle))
    const key=actor+':'+p.oj
    check(!linksFor(user,s)[p.oj]&&s.bindings[key]?.status!=='pending','请先解除或撤回原绑定')
    ensureFree(p.oj,handle,actor,s,roster)
    s.bindings[key]={id,by:actor,oj:p.oj,handle,status:'pending',at:now}
    return '绑定已申请，等待核验'
  }
  if(op==='review'){
    const {b,status,repeat}=bindingReviewTarget(s,roster,user,p)
    if(!repeat){
      if(p.accept&&b.oj==='ybt')b.ownershipVerified=true
      b.status=status;b.reviewer=actor;b.reviewed=now
    }
    return p.accept?'绑定已通过':'绑定已驳回'
  }
  if(op==='unlink'){
    strict(p,['oj','ticket'])
    check(boundPlatforms.includes(p.oj))
    const key=actor+':'+p.oj,entry=s.bindings[key]
    check(entry?entry.id===p.ticket&&['pending','approved'].includes(entry.status):p.oj!=='ybt'&&p.ticket==='legacy'&&user.links?.[p.oj],'绑定已变动，请刷新')
    s.bindings[key]={id,by:actor,oj:p.oj,status:'revoked',at:now}
    return '已取消绑定，历史记录保留'
  }
  if(op==='topic'){
    strict(p,['title','body','section','problem'])
    check(sections.includes(p.section))
    check(!p.problem||typeof p.problem==='string'&&/^[\w.-]{1,60}$/.test(p.problem))
    s.topics[id]={id,title:topicText(p.title,60),body:topicText(p.body,5000),section:p.section,problem:p.problem||'',by:actor,at:now,last:now,replies:[]}
    return '已发布到小组讨论区'
  }
  if(op==='reply'){
    strict(p,['topic','body'])
    check(isId(p.topic)&&s.topics[p.topic]&&!s.topics[p.topic].locked,'讨论已锁定或不存在')
    const topic=s.topics[p.topic]
    topic.replies.push({id,body:topicText(p.body,3000),by:actor,at:now});topic.last=now
    return '已回复'
  }
  if(op==='lockTopic'){
    strict(p,['topic','locked'])
    check(elevated(user)&&isId(p.topic)&&s.topics[p.topic]&&typeof p.locked==='boolean','无权操作')
    s.topics[p.topic].locked=p.locked
    return '讨论状态已更新'
  }
  if(op==='event'){
    strict(p,['title','start','duration','tasks'])
    check(elevated(user),'只有管理员或站长能发布小组赛')
    check(Number.isSafeInteger(p.start)&&p.start>0&&p.start<4102444800000&&Number.isInteger(p.duration)&&p.duration>=5&&p.duration<=1440)
    check(Array.isArray(p.tasks)&&p.tasks.length>=1&&p.tasks.length<=30&&p.tasks.every(x=>typeof x==='string'&&/^[\w.-]{1,60}$/.test(x))&&new Set(p.tasks).size===p.tasks.length)
    s.events[id]={id,title:topicText(p.title,60),start:p.start,duration:p.duration,tasks:p.tasks,by:actor,at:now}
    return '小组公开题练习赛已发布'
  }
  throw Error('记录操作不受支持')
}

