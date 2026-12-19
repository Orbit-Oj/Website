// The only privileged registration worker. No browser token, issue body or
// untrusted branch is ever executed. The GitHub App only needs Members:write
// and Single file:write on members.json in the three roster repositories.
import {pathToFileURL} from 'node:url'
import {isDeepStrictEqual} from 'node:util'

export const ORG='Orbit-Oj', OWNER='281339078', TEAM='orbit-members'
export const REG_TITLE='[Orbit] register v1', REG_BODY='orbit.registration.v1'
export const ROLE_TITLE='[Orbit] role v1'
const WEBSITE=`/repos/${ORG}/Website`, rosterRepos=['Users','Mail','Submissions']
const fail=(ok,message='Invalid registration request')=>{if(!ok)throw new Error(message)}
const reject=(ok,message)=>{if(!ok){const e=new Error(message);e.rejected=true;throw e}}
const id=s=>typeof s==='string'&&/^[1-9]\d{0,18}$/.test(s)
const user=u=>u?.type==='User'&&Number.isSafeInteger(u.id)&&u.id>0&&typeof u.login==='string'&&/^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,38})$/.test(u.login)
export function parseIssue(issue){
  fail(issue?.state==='open'&&!issue.pull_request&&Number.isSafeInteger(issue.number)&&issue.number>0&&user(issue.user))
  const actor=String(issue.user.id),login=issue.user.login
  if(issue.title===REG_TITLE){fail(issue.body?.trim()===REG_BODY);return {op:'register',actor,login}}
  fail(issue.title===ROLE_TITLE&&actor===OWNER)
  const m=/^orbit\.role\.v1:([1-9]\d{0,18}):(member|admin)$/.exec(issue.body?.trim()||'')
  fail(m&&m[1]!==OWNER)
  return {op:'role',actor,login,target:m[1],role:m[2]}
}
export function checkRoster(list){
  fail(list?.version===1&&Array.isArray(list.members),'Invalid roster schema')
  const seen=new Set(),names=new Set()
  for(const m of list.members){
    const name=typeof m.login==='string'?m.login.toLowerCase():''
    fail(id(m.id)&&/^[a-z0-9][a-z0-9-]{0,38}$/.test(name)&&!seen.has(m.id)&&!names.has(name)&&
      ['owner','member','admin'].includes(m.role)&&m.links&&typeof m.links==='object'&&!Array.isArray(m.links),'Invalid roster row')
    fail((m.id===OWNER)===(m.role==='owner'),'Owner identity must never change')
    seen.add(m.id);names.add(name)
  }
  fail(seen.has(OWNER),'Missing owner')
  return list
}
const URLROOT='https://api.github.com'
export function github(token,fetcher=fetch){
  fail(typeof token==='string'&&token.length>0,'Missing GitHub credential')
  return async (path,{method='GET',body,missing=false}={})=>{
    fail(path.startsWith('/')&&!path.startsWith('//')&&!path.includes('\\')&&!path.includes('..'),'Unsafe API route')
    const response=await fetcher(URLROOT+path,{method,headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','Content-Type':'application/json'},
      body:body===undefined?undefined:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(20000)})
    if(missing&&response.status===404)return null
    if(!response.ok){const e=new Error('GitHub API '+method+' '+response.status);e.status=response.status;throw e}
    return response.status===204?null:response.json()
  }
}
// GitHub Actions workload federation: no private key, client secret, or long-lived credential.
// This App trusts only Website/.github/workflows/registration.yml on main.
export async function getAppApi(clientId,requestUrl,requestToken,fetcher=fetch,{pat=false}={}){
  fail(/^[A-Za-z0-9]+$/.test(clientId||'')&&requestToken,'Missing OIDC configuration')
  const url=new URL(requestUrl)
  fail(url.protocol==='https:'&&url.username===''&&url.password==='','Invalid OIDC endpoint')
  url.searchParams.set('audience','https://github.com/login/oauth')
  const oidc=await fetcher(url,{headers:{Authorization:'Bearer '+requestToken},redirect:'error',signal:AbortSignal.timeout(20000)})
  fail(oidc.ok,'OIDC credential request failed')
  const token=(await oidc.json()).value
  const app=github(token,fetcher),suffix='?client_id='+encodeURIComponent(clientId)
  const inst=await app('/orgs/'+ORG+'/installation'+suffix)
  fail(inst?.account?.login?.toLowerCase()===ORG.toLowerCase()&&Number.isSafeInteger(inst.id),'Wrong app installation')
  const permissions={members:'write',single_file:'write',...(pat?{personal_access_token_requests:'write'}:{})}
  const result=await app('/app/installations/'+inst.id+'/access_tokens'+suffix,{method:'POST',body:{repositories:rosterRepos,permissions}})
  fail(result.permissions?.members==='write'&&result.permissions?.single_file==='write'&&result.permissions?.contents!=='write'&&(!pat||result.permissions?.personal_access_token_requests==='write'),'Wrong installation permissions')
  return github(result.token,fetcher)
}
const rosterPath=repo=>`/repos/${ORG}/${repo}/contents/members.json`
export async function readRoster(api,repo){
  fail(rosterRepos.includes(repo))
  const r=await api(rosterPath(repo)+'?ref=main')
  fail(r?.encoding==='base64'&&/^[a-f0-9]{40,64}$/.test(r.sha),'Cannot read roster')
  const list=checkRoster(JSON.parse(Buffer.from(r.content,'base64').toString('utf8')))
  return {list,sha:r.sha}
}
async function writeRoster(api,repo,previous,next){
  checkRoster(next)
  if(isDeepStrictEqual(previous.list,next))return previous
  await api(rosterPath(repo),{method:'PUT',body:{sha:previous.sha,branch:'main',message:'Orbit: synchronize member permissions',content:Buffer.from(JSON.stringify(next,null,2)+'\n').toString('base64')}})
  return readRoster(api,repo)
}
// All changes are journaled in the authoritative Users roster before copies
// are touched. Before processing any new request, finish a partially completed
// change. In particular, demotion updates worker ACLs before it is reported as
// complete. The CAS (file SHA) prevents clobbering concurrent maintainer edits.
export async function finishSync(api){
  const top=await readRoster(api,'Users')
  if(!top.list.pendingMembers)return top
  const desired=checkRoster({version:1,members:top.list.pendingMembers})
  for(const repo of rosterRepos.slice(1))await writeRoster(api,repo,await readRoster(api,repo),desired)
  return writeRoster(api,'Users',top,desired)
}
export async function changeMembers(api,transform){
  const top=await finishSync(api),next=checkRoster({version:1,members:transform(structuredClone(top.list.members))})
  if(isDeepStrictEqual(next.members,top.list.members))return top
  await writeRoster(api,'Users',top,{...top.list,pendingMembers:next.members})
  return finishSync(api)
}
async function verifyTeam(api){
  const t=await api(`/orgs/${ORG}/teams/${TEAM}`)
  fail(Number.isSafeInteger(t?.id)&&t.slug===TEAM,'Member team unavailable')
  return t
}
async function membership(api,login){return api(`/orgs/${ORG}/memberships/${encodeURIComponent(login)}`,{missing:true})}
export async function handleRequest(api,issue,{open=true}={}){
  const req=parseIssue(issue)
  // Read trusted GitHub identity again; never take a handle/role from a registration body.
  const account=await api('/users/'+encodeURIComponent(req.login),{missing:true})
  reject(user(account)&&String(account.id)===req.actor,'GitHub identity has changed; reopen a new request')
  const roster=(await finishSync(api)).list
  if(req.op==='role'){
    fail(roster.members.some(m=>m.id===req.actor&&m.role==='owner'),'Owner verification failed')
    const own=await membership(api,account.login)
    fail(own?.state==='active'&&own.role==='admin','Organization owner verification failed')
    const target=roster.members.find(m=>m.id===req.target)
    reject(target&&target.role!=='owner','Unregistered target')
    if(req.role==='admin'){const tm=await membership(api,target.login);reject(tm?.state==='active'&&tm.role==='member','Target is not an active ordinary organization member')}
    await changeMembers(api,members=>members.map(m=>m.id===req.target?{...m,role:req.role}:m))
    return 'role-updated'
  }
  if(!open)return 'disabled'
  const existing=roster.members.find(m=>m.id===req.actor)
  const org=await membership(api,account.login)
  // Existing owners/admins retain their role on a duplicate registration.
  if(existing&&org?.state==='active'){
    if(existing.login!==account.login)await changeMembers(api,members=>members.map(m=>m.id===req.actor?{...m,login:account.login}:m))
    return 'registered'
  }
  reject(req.actor!==OWNER,'The owner must remain an active owner')
  if(existing?.role==='admin')await changeMembers(api,members=>members.map(m=>m.id===req.actor?{...m,role:'member'}:m))
  const team=await verifyTeam(api)
  if(org?.state==='pending')return 'pending'
  if(!org){
    // role and team never come from the request. A GitHub invitation still
    // requires the account holder to accept it; membership is not yet active.
    await api(`/orgs/${ORG}/invitations`,{method:'POST',body:{invitee_id:account.id,role:'direct_member',team_ids:[team.id]}})
    return 'invited'
  }
  reject(org.state==='active'&&org.role==='member','Unexpected organization membership')
  const teamPath=`/orgs/${ORG}/teams/${TEAM}/memberships/${encodeURIComponent(account.login)}`
  const tm=await api(teamPath,{missing:true})
  if(tm?.state!=='active'){
    const added=await api(teamPath,{method:'PUT',body:{role:'member'}})
    if(added?.state!=='active')return 'pending'
  }
  await changeMembers(api,members=>members.some(m=>m.id===req.actor)?members:members.concat({id:req.actor,login:account.login,role:'member',links:{}}))
  return 'registered'
}
// The app only reviews explicitly named, least-privilege Orbit tokens. Keep
// every other request pending for the owner, including owner/admin GitHub PATs.
const PAT_PATH=`/orgs/${ORG}/personal-access-token-requests`
const PAT_CORE=['Database','Submissions','Users']
const plain=v=>v&&Object.getPrototypeOf(v)===Object.prototype
export function allowedPat(req,{mail=false,now=Date.now()}={}){
  if(!plain(req)||!Number.isSafeInteger(req.id)||req.id<=0||!user(req.owner)||String(req.owner.id)===OWNER||req.token_name!=='Orbit-OJ'||req.repository_selection!=='selected'||req.token_expired!==false)return false
  const issued=Date.parse(req.created_at),expires=Date.parse(req.token_expires_at)
  if(!Number.isFinite(issued)||!Number.isFinite(expires)||issued>now+300000||expires<=now||expires-issued>90*86400000+300000)return false
  const p=req.permissions
  if(!plain(p)||!Object.keys(p).every(k=>['repository','organization','other'].includes(k))||!plain(p.repository))return false
  if(['organization','other'].some(k=>p[k]!==undefined&&(!plain(p[k])||Object.keys(p[k]).length)))return false
  const r=p.repository
  if(r.contents!=='read'||r.issues!=='write'||r.metadata!=='read'||Object.keys(r).some(k=>!['contents','issues','metadata'].includes(k)))return false
  return true
}
export function allowedPatRepos(rows,{mail=false}={}){
  if(!Array.isArray(rows)||rows.some(r=>!plain(r)||r.private!==true||typeof r.full_name!=='string'||typeof r.name!=='string'||r.full_name.toLowerCase()!==(ORG+'/'+r.name).toLowerCase()))return false
  const names=rows.map(r=>r.name).sort(),core=PAT_CORE.slice().sort(),withMail=[...PAT_CORE,'Mail'].sort()
  return isDeepStrictEqual(names,core)||mail&&isDeepStrictEqual(names,withMail)
}
export async function reviewPats(api,{checkOnly=false,mail=false,now=Date.now()}={}){
  const roster=(await readRoster(api,'Users')).list
  // API scans are bounded. A response change or truncated repo list fails safe.
  let approved=0,seen=0
  for(let page=1;page<=10;page++){
    const requests=await api(`${PAT_PATH}?per_page=100&page=${page}`)
    fail(Array.isArray(requests),'Unexpected token requests response')
    seen+=requests.length
    if(checkOnly)return {seen,approved}
    for(const req of requests){
      if(!allowedPat(req,{mail,now}))continue
      const existing=roster.members.find(m=>m.id===String(req.owner.id)&&m.login.toLowerCase()===req.owner.login.toLowerCase()&&['member','admin'].includes(m.role))
      if(!existing)continue
      const account=await api('/users/'+encodeURIComponent(req.owner.login),{missing:true})
      if(!user(account)||account.id!==req.owner.id)continue
      const org=await membership(api,account.login)
      if(org?.state!=='active'||org.role!=='member')continue
      const team=await api(`/orgs/${ORG}/teams/${TEAM}/memberships/${encodeURIComponent(account.login)}`,{missing:true})
      if(team?.state!=='active'||team.role!=='member')continue
      const repos=await api(`${PAT_PATH}/${req.id}/repositories?per_page=100&page=1`)
      if(!allowedPatRepos(repos,{mail}))continue
      // A stale request may have been withdrawn or reviewed by the owner.
      try{await api(`${PAT_PATH}/${req.id}`,{method:'POST',body:{action:'approve',reason:'Orbit-OJ member token: selected private repositories, contents read, issues write, limited expiration.'}});approved++}
      catch(e){if(![404,422].includes(e.status))throw e}
      if(approved>=25)return {seen,approved}
    }
    if(requests.length<100)break
  }
  return {seen,approved}
}
const messages={
  'invited':'已发送 GitHub 组织邀请。请登录 GitHub 后打开 https://github.com/orgs/Orbit-Oj/invitation 接受邀请，等待本申请处理完成。请勿在 Issue 中填写 Token。',
  'registered':'注册完成。请返回 Orbit-OJ，创建本人细粒度 Token 并登录。请勿在 Issue 中填写 Token。',
  'role-updated':'站内角色已更新，相关权限清单同步完成。',
  'disabled':'开放注册暂未启用。',
  'invalid':'请求无法处理。请检查 GitHub 账号状态与申请格式；角色变更仅限服主。若邀请达到 GitHub 限额，请稍后重新申请。'
}
export async function drain(api,publicApi,{open=true,checkOnly=false}={}){
  // Probe all three private files before issuing any new invitations.
  for(const repo of rosterRepos)await readRoster(api,repo)
  await verifyTeam(api)
  await finishSync(api)
  if(checkOnly)return
  let handled=0,invites=0
  for(let page=1;page<=10;page++){
    const issues=await publicApi(`${WEBSITE}/issues?state=open&sort=created&direction=asc&per_page=100&page=${page}`)
    for(const issue of issues){
      if(issue.pull_request||![REG_TITLE,ROLE_TITLE].includes(issue.title))continue
      let req
      try{req=parseIssue(issue)}catch{await reply(publicApi,issue,'invalid');continue}
      if(req.op==='register'&&!open)continue
      if(req.op==='register'&&invites>=10)continue
      // Don't lose pending invite rows when many users register concurrently.
      // A scheduled run retries API errors and checks accepted invitations.
      let result
      try{result=await handleRequest(api,issue,{open})}catch(e){if(e.rejected||e.status===422){await reply(publicApi,issue,'invalid');continue}throw e}
      if(result==='invited'){invites++;await reply(publicApi,issue,result,false)}
      else if(result!=='pending')await reply(publicApi,issue,result)
      if(result!=='pending'&&++handled>=60)return
    }
    if(issues.length<100)return
  }
}
async function reply(api,issue,result,close=true){
  await api(`${WEBSITE}/issues/${issue.number}/comments`,{method:'POST',body:{body:messages[result]}})
  if(close)await api(`${WEBSITE}/issues/${issue.number}`,{method:'PATCH',body:{state:'closed'}})
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  try{
    fail(process.env.GITHUB_ACTIONS==='true'&&process.env.GITHUB_REPOSITORY===`${ORG}/Website`&&process.env.GITHUB_REF==='refs/heads/main','Trusted workflow required')
    const pat=process.env.ORBIT_PAT_APPROVAL_CONFIGURED==='true'
    const api=await getAppApi(process.env.ORBIT_APP_CLIENT_ID,process.env.ACTIONS_ID_TOKEN_REQUEST_URL,process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN,fetch,{pat})
    await drain(api,github(process.env.GH_TOKEN),{open:process.env.ORBIT_OPEN_REGISTRATION==='true',checkOnly:process.env.ORBIT_CHECK_ONLY==='true'})
    if(pat){
      const report=await reviewPats(api,{checkOnly:process.env.ORBIT_CHECK_ONLY==='true'||process.env.ORBIT_PAT_AUTO_APPROVAL!=='true',mail:process.env.ORBIT_SHARED_MAIL==='true'})
      console.log('PAT queue checked. Requests inspected:',report.seen,'Approved:',report.approved)
    }
    console.log('Registration queue processed successfully')
  }catch(e){console.error('Registration paused; check app permissions, organization team, and GitHub API status.',e.status||'configuration/validation');process.exitCode=1}
}
