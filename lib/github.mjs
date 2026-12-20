import {inflateCatalog} from './catalog.mjs'
import {check,member,packet,empty} from './core.mjs'
const ROOT='https://api.github.com'
export async function api(token,route,{method='GET',body,raw=false,binary=false}={}){
  check(route==='/user'||/^\/repos\/Orbit-Oj\/(Users|Database|Submissions|Mail|Releases)(\/|$)/.test(route),'非法接口')
  const url=new URL(route,ROOT)
  check(url.origin===ROOT&&!route.includes('..')&&!route.includes('\\'))
  const headers={Accept:raw?'application/vnd.github.raw+json':'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'}
  if(token)headers.Authorization='Bearer '+token
  if(body)headers['Content-Type']='application/json'
  const r=await fetch(url,{headers,method,body:body?JSON.stringify(body):undefined,credentials:'omit',
    redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(21000),cache:'no-store'})
  if(!r.ok){
    const err=Error(({401:'登录凭证已失效',403:'权限不足或请求频率过高',404:'仓库不可用，请检查授权范围',422:'GitHub 未接受此请求'})[r.status]||'GitHub 请求失败 '+r.status)
    err.status=r.status
    err.rateLimited=r.status===403&&(r.headers.get('X-RateLimit-Remaining')==='0'||r.headers.has('Retry-After'))
    throw err
  }
  return binary?r.arrayBuffer():raw?r.text():r.json()
}
export async function content(token,repo,path,asText=false){
  check(/^[A-Za-z0-9._/-]+$/.test(path)&&!path.includes('..'))
  const value=await api(token,'/repos/Orbit-Oj/'+repo+'/contents/'+path+'?ref=main',{raw:true})
  return asText?value:JSON.parse(value)
}
export async function databaseFile(token,path){
  check(/^(catalog\/(?:at|cf|lg|ybt)-\d+\.json\.gz|catalog\/text\/(?:lg|cf|at|ybt)-[a-f0-9]{2}\.json\.gz|problems\/(?:ccf|papers)\/[a-zA-Z0-9_-]+\.pdf)$/.test(path),'非法文件路径')
  return api(token,'/repos/Orbit-Oj/Database/contents/'+path+'?ref=main',{raw:true,binary:true})
}
async function loginRead(repo,read,roster=false){
  try{return await read()}catch(error){
    if(![403,404].includes(error?.status)||error?.rateLimited)throw error
    const message=roster
      ? '无法读取 Users 成员名单。请确认注册已完成、Token 已获批，并已选择 Users 仓库且 Contents 为只读。'
      : '无法读取 '+repo+' 仓库。请确认 Token 已获批，并已为该仓库授予 Contents 只读权限。'
    throw Object.assign(new Error(message),{status:error.status,loginAccess:true})
  }
}
export async function signIn(token,previous){
  const login=await api(token,'/user')
  const roster=await loginRead('Users',()=>content(token,'Users','members.json'),true)
  check(Array.isArray(roster?.members),'成员名单暂时无法验证，请联系站长。')
  let me
  try{me=member(roster,String(login.id))}catch{
    throw Object.assign(new Error('当前 GitHub 账号尚未完成注册，或成员资格已撤销。请点击「检查注册状态」查看回执，并确认登录的是同一 GitHub 账号。'),{loginAccess:true})
  }
  const verifyRepo=async repo=>{
    const meta=await api(token,'/repos/Orbit-Oj/'+repo)
    check(meta.private===true && meta.full_name.toLowerCase()==='orbit-oj/'+repo.toLowerCase(),'请检查私库可见性')
    if(me.role!=='owner')check(!meta.permissions?.push,'站内成员和管理员不应拥有 GitHub 仓库写权限')
    return repo
  }
  const checks=await Promise.all(['Users','Submissions','Database'].map(repo=>loginRead(repo,()=>verifyRepo(repo))))
  // Private mail is optional; a new registrant must not need access to it just to practice.
  let mail=empty('Mail'),mailAccess=false
  try{await verifyRepo('Mail');mail=await content(token,'Mail','data/state.json');checks.push('Mail');mailAccess=true}
  catch(e){if(![403,404].includes(e.status))throw e}
  const [records,manifest]=await Promise.all([
    loginRead('Submissions',()=>content(token,'Submissions','data/state.json')),
    loginRead('Database',()=>content(token,'Database','index.json'))
  ])
  const bank=await loginRead('Database',()=>inflateCatalog(manifest,path=>databaseFile(token,path),previous))
  return {me,roster,records,mail,bank,checks,mailAccess}
}
export async function enqueue(token,scope,request){
  check(['Mail','Submissions'].includes(scope))
  // Issue text is never interpolated into shell or HTML. The Mail payload is already encrypted.
  const ticket=await api(token,'/repos/Orbit-Oj/'+scope+'/issues',{method:'POST',body:{title:'[Orbit] request v1',body:packet(request)}})
  return ticket.number
}
export function normalizeProblem(row){
  const {oj,id,title,level,tags}=row
  check(['at','cf','lg','ybt','acw','orbit'].includes(oj)&&typeof id==='string'&&/^[\w.-]{1,60}$/.test(id)&&typeof title==='string'&&typeof level==='string'&&Array.isArray(tags)&&tags.every(t=>typeof t==='string'))
  if(oj==='acw')check(/^ACW[1-9]\d{0,8}$/.test(id)&&row.url==='https://www.acwing.com/problem/content/'+id.slice(3)+'/'&&!row.solutionUrl,'AcWing 原题链接无效')
  const clean={id,oj,title,level,tags}
  if(row.aliases){
    check(Array.isArray(row.aliases)&&row.aliases.length<=512&&row.aliases.every(a=>typeof a==='string'&&/^[\w.-]{1,80}$/.test(a)))
    clean.aliases=row.aliases
  }
  if(Number.isInteger(row.estimate))clean.estimate=row.estimate
  if(row.packet){
    const {file,sha256,detail,solution}=row.packet
    check(/^catalog\/text\/(?:lg|cf|at|ybt)-[a-f0-9]{2}\.json\.gz$/.test(file)&&/^[a-f0-9]{64}$/.test(sha256)&&
      typeof detail==='boolean'&&typeof solution==='boolean')
    clean.packet={file,sha256,detail,solution}
  }
  if(row.paper){
    const {file,page,source,sha256}=row.paper
    check(/^problems\/ccf\/[a-zA-Z0-9-]+\.pdf$/.test(file)&&Number.isInteger(page)&&page>0&&page<200&&
      /^https:\/\/noi\.ccf\.org\.cn\/zxzy\/lnzl\/jszl\/\d{4}-\d\d-\d\d\/\d+\.shtml$/.test(source)&&/^[a-f0-9]{64}$/.test(sha256))
    clean.paper={file,page,source,sha256}
  }
  for(const key of ['url','solutionUrl']){
    if(!row[key])continue
    const u=new URL(row[key])
    const beginner=oj==='ybt'&&/^YBTB[1-9]\d*$/.test(id)&&u.hostname==='bas.ssoier.cn'&&u.pathname==='/problem_show.php'&&/^\?pid=3\d{3}$/.test(u.search)&&!u.hash
    check(u.protocol==='https:'&& (oj==='acw'||beginner||['atcoder.jp','codeforces.com','www.luogu.com.cn','www.luogu.com','ybt.ssoier.cn'].includes(u.hostname))&&!u.username&&!u.password&&!u.port)
    clean[key]=u.href
  }
  if(row.document){
    const {file,page,sha256}=row.document
    check(/^problems\/papers\/[a-zA-Z0-9_-]+\.pdf$/.test(file)&&Number.isInteger(page)&&page>0&&page<=999&&
      /^[a-f0-9]{64}$/.test(sha256)&&['cf','at'].includes(oj)&&clean.url&&!row.paper)
    clean.paper={file,page,source:clean.url,sha256,provider:oj==='cf'?'Codeforces':'AtCoder'}
  }
  for(const key of ['detailFile','solutionFile']){
    if(row[key]){check(/^problems\/[a-zA-Z0-9_./-]+$/.test(row[key])&&!row[key].includes('..'));clean[key]=row[key]}
  }
  if(row.detail)clean.detail=row.detail
  if(typeof row.solution==='string')clean.solution=row.solution
  return clean
}
export function stableUpdate(data,current){
  const valid=s=>typeof s==='string'&&/^\d{1,7}\.\d{1,7}\.\d{1,7}$/.test(s)
  check(data.schema===1&&valid(current)&&Array.isArray(data.versions))
  const compare=(a,b)=>{const x=a.split('.'),y=b.split('.');return x[0]-y[0]||x[1]-y[1]||x[2]-y[2]}
  for(const v of data.versions){
    check(valid(v.version)&&Array.isArray(v.files)&&v.files.length>0)
    for(const f of v.files) check(/^Orbit-OJ[-a-zA-Z0-9._]*\.(exe|msi|apk|html|zip)$/.test(f.name)&&f.url==='https://github.com/Orbit-Oj/Releases/releases/download/v'+v.version+'/'+f.name&&/^[a-f0-9]{64}$/.test(f.sha256)&&Number.isSafeInteger(f.size)&&f.size>0)
  }
  return data.versions.filter(v=>compare(v.version,current)>0).sort((a,b)=>compare(b.version,a.version))[0]||null
}

