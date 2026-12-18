import {check,member,packet} from './core.mjs'
const ROOT='https://api.github.com'
export async function api(token,route,{method='GET',body,raw=false}={}){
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
    throw err
  }
  return raw?r.text():r.json()
}
export async function content(token,repo,path,asText=false){
  check(/^[A-Za-z0-9._/-]+$/.test(path)&&!path.includes('..'))
  const value=await api(token,'/repos/Orbit-Oj/'+repo+'/contents/'+path+'?ref=main',{raw:true})
  return asText?value:JSON.parse(value)
}
export async function signIn(token){
  const login=await api(token,'/user')
  const roster=await content(token,'Users','members.json')
  const me=member(roster,String(login.id))
  const checks=await Promise.all(['Users','Mail','Submissions','Database'].map(async repo=>{
    const meta=await api(token,'/repos/Orbit-Oj/'+repo)
    check(meta.private===true && meta.full_name.toLowerCase()==='orbit-oj/'+repo.toLowerCase(),'请检查私库可见性')
    if(me.role==='member')check(!meta.permissions?.push,'普通成员不应有仓库写权限')
    return repo
  }))
  const [records,mail,bank]=await Promise.all([content(token,'Submissions','data/state.json'),content(token,'Mail','data/state.json'),content(token,'Database','index.json')])
  return {me,roster,records,mail,bank,checks}
}
export async function enqueue(token,scope,request){
  check(['Mail','Submissions'].includes(scope))
  // Issue text is never interpolated into shell or HTML. The Mail payload is already encrypted.
  const ticket=await api(token,'/repos/Orbit-Oj/'+scope+'/issues',{method:'POST',body:{title:'[Orbit] request v1',body:packet(request)}})
  return ticket.number
}
export function normalizeProblem(row){
  const {oj,id,title,level,tags}=row
  check(['at','cf','lg','orbit'].includes(oj)&&typeof id==='string'&&/^[\w.-]{1,60}$/.test(id)&&typeof title==='string'&&typeof level==='string'&&Array.isArray(tags)&&tags.every(t=>typeof t==='string'))
  const clean={id,oj,title,level,tags}
  for(const key of ['url','solutionUrl']){
    if(!row[key])continue
    const u=new URL(row[key])
    check(u.protocol==='https:'&& ['atcoder.jp','codeforces.com','www.luogu.com.cn','www.luogu.com'].includes(u.hostname)&&!u.username&&!u.password&&!u.port)
    clean[key]=u.href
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
