// Named, same-origin reads for the Opt-in OAuth deployment. No generic GitHub
// route, browser-held GitHub token, or legacy PAT is accepted by this module.
import {check,empty} from './core.mjs'
import {inflateCatalog} from './catalog.mjs'

const orbitV2FilePath=/^(catalog\/(?:at|cf|lg|ybt)-\d+\.json\.gz|catalog\/text\/(?:at|cf|lg|ybt)-[a-f0-9]{2}\.json\.gz|problems\/(?:ccf|papers)\/[a-zA-Z0-9_-]+\.pdf)$/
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
  const get=async(path,{binary=false,logout=false}={})=>{
    const url=new URL(path,origin)
    check(url.origin===origin,'新版登录只支持同源访问')
    const response=await fetchImpl(url,{
      method:logout?'POST':'GET',credentials:'same-origin',cache:'no-store',redirect:'error',
      referrerPolicy:'no-referrer',signal:AbortSignal.timeout(21000),
      headers:{Accept:binary?'application/octet-stream':'application/json'}
    })
    if(!response.ok){
      const error=Error(({401:'尚未登录新版 Orbit OJ',403:'此账号没有新版 Orbit OJ 的访问权限',404:'新版 Orbit OJ 接口尚未就绪'})[response.status]||'新版 Orbit OJ 服务暂时不可用')
      error.status=response.status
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
  const profile=async()=>{
    const result=await get('/api/oj/profile')
    const me=orbitV2Identity(result?.me,true),rows=result.roster?.members
    check(Array.isArray(rows),'新版 Orbit OJ 未返回成员信息')
    const members=rows.map(row=>orbitV2Identity(row))
    const mine=members.find(member=>member.id===me.id)
    check(mine?.login===me.login&&mine.role===me.role&&new Set(members.map(x=>x.id)).size===members.length,'无法验证新版登录身份')
    return {me,roster:{members}}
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
  return Object.freeze({
    authStart:new URL('/auth/start',origin).href,
    logout:()=>get('/auth/logout',{logout:true}),
    profile,catalog,catalogFile,records,
    async load(previous){
      const {me,roster}=await profile()
      const [submissions,manifest]=await Promise.all([records(),catalog()])
      const bank=await inflateCatalog(manifest,catalogFile,previous)
      return {me,roster,records:submissions,mail:empty('Mail'),mailAccess:false,bank,checks:[]}
    }
  })
}
