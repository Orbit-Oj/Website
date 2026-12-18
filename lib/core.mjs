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
export function validHandle(oj,h) {
  check(typeof h==='string' && (oj==='cf'?/^[\w.-]{1,32}$/:oj==='at'?/^[A-Za-z0-9_]{1,32}$/:oj==='lg'?/^[1-9]\d{0,14}$/:/^$/).test(h) && ['cf','at','lg'].includes(oj),'平台或用户标识无效')
  return h
}
export const platName={cf:'Codeforces',at:'AtCoder',lg:'洛谷',orbit:'Orbit'}
export function resultLink(oj,contest,rid) {
  if (oj==='cf') return 'https://codeforces.com/contest/'+contest+'/submission/'+rid
  if (oj==='at') return 'https://atcoder.jp/contests/'+contest+'/submissions/'+rid
  return 'https://www.luogu.com.cn/record/'+rid
}
// Normalized historical data never accepts source code.
export function normalize(oj,handle,row) {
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
export async function applyRequest({scope,roster,state,actor,req,now,fetchRows}) {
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
    } else if(op==='import'||op==='sync'){
      if(op==='import')check(elevated(user),'仅管理员或站长可以导入指定用户')
      strict(p,op==='import'?['oj','handle','rows','cursor']:['oj','cursor'])
      const oj=p.oj,handle=validHandle(oj,op==='sync'?user.links?.[oj]:p.handle)
      const cursor=p.cursor??0
      check(Number.isSafeInteger(cursor)&&cursor>=0&&cursor<=4102444800)
      const result=p.rows===undefined?await fetchRows(oj,handle,cursor):{rows:p.rows,next:null}
      check(Array.isArray(result.rows)&& result.rows.length<=500)
      let added=0,changed=0,kept=0
      for(const row of result.rows){
        const entry=normalize(oj,handle,row), prior=s.records[entry.key]
        const origin=p.rows===undefined?'query':'file'
        if(prior){
          if(prior.correctedBy||prior.handle.toLowerCase()!==handle.toLowerCase()||
            prior.origin==='query'&&origin==='file'){kept++;continue}
          if(prior.result===entry.result && prior.score===entry.score && prior.visibility===entry.visibility && prior.origin===origin)continue
          changed++
        } else added++
        s.records[entry.key]={...entry,origin,rev:(prior?.rev??0)+1,archivedBy:actor}
      }
      const slot=oj+':'+handle.toLowerCase()
      s.sync[slot]={at:now,handle,oj,next:result.next??null,count:result.rows.length}
      summary='新增 '+added+' 条，更新 '+changed+' 条，保留 '+kept+' 条'+(result.next!=null?'，还有下一批':'')
    } else throw Error('记录操作不受支持')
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
