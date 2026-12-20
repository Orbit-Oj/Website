export const SITE='https://orbit-oj.github.io'
export const LIVE_SITE='https://orbit-oj-auth-lab.pages.dev'
export function taskJob(raw){
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||!Object.keys(raw).every(k=>['oj','id','handle','code','url'].includes(k))||!['oj','id','handle','code'].every(k=>Object.hasOwn(raw,k))||!['cf','at','ybt'].includes(raw.oj))throw Error('不支持该平台')
  const {oj,id,handle,code,url}=raw
  if(typeof code!=='string'||!code.trim()||code.length>30000||/github_pat_|gh[pousr]_[A-Za-z0-9]{20,}|-----BEGIN .*PRIVATE KEY-----/.test(code))throw Error('代码为空、过长或疑似包含密钥')
  if(typeof handle!=='string'||!(oj==='ybt'?/^Uid[1-9]\d{0,14}$/:oj==='at'?/^[A-Za-z0-9_]{1,32}$/:/^[\w.-]{1,32}$/).test(handle))throw Error('请先绑定本人账号')
  let origin,path,contest,problem
  if(oj==='cf'){
    const m=/^CF([1-9]\d{0,9})([A-Z][A-Z0-9]*)$/.exec(id)
    if(!m)throw Error('CF 题号有误')
    origin='https://codeforces.com';contest=m[1];problem=m[2];path='/contest/'+contest+'/submit?submittedProblemIndex='+problem
  }else if(oj==='at'){
    const m=/^https:\/\/atcoder\.jp\/contests\/([\w.-]+)\/tasks\/([\w.-]+)$/.exec(url)
    if(!m||m[2]!==id||m[1]==='.'||m[1]==='..')throw Error('AtCoder 题号有误')
    origin='https://atcoder.jp';contest=m[1];problem=m[2];path='/contests/'+contest+'/submit?taskScreenName='+encodeURIComponent(problem)
  }else{
    const m=/^YBT([1-9]\d{0,9})$/.exec(id)
    if(!m)throw Error('一本通题号有误')
    origin='https://ybt.ssoier.cn';problem=m[1];path='/problem_show.php?pid='+problem
  }
  return {oj,id,handle,code,origin,contest,problem,destination:origin+path}
}
export function fromOrbit(url){try{const u=new URL(url);return !u.username&&!u.password&&(u.origin===LIVE_SITE&&u.pathname==='/app'||u.origin===SITE&&['/Website/','/Website/index.html','/','/index.html'].includes(u.pathname))}catch{return false}}
export function allowedPage(job,url){try{const u=new URL(url);return u.origin===job.origin&& (job.oj==='at'?u.pathname==='/contests/'+job.contest+'/submit':job.oj==='cf'?u.pathname==='/contest/'+job.contest+'/submit':u.pathname==='/problem_show.php'&&u.searchParams.get('pid')===job.problem||u.pathname==='/submit.php'&&u.searchParams.get('pid')===job.problem)}catch{return false}}

// These are workflow states only. No challenge image, token, cookie, password,
// page HTML, text input, or account information is returned to the workbench.
export const jobPhases=Object.freeze(['checking','confirm','login','verification','manual','requested','returned','cancelled','closed'])
export const runnerPhases=Object.freeze(['confirm','login','verification','manual','requested','cancelled'])
export const validJobId=id=>typeof id==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(id)
export function canControlJob(state,sender,now=Date.now()){
  return !!(state&&validJobId(state.id)&&state.expires>=now&&fromOrbit(sender?.url)&&
    sender.frameId===0&&Number.isInteger(sender.tab?.id)&&sender.tab.id===state.sourceTab)
}
export function publicJobStatus(state){return {id:state.id,phase:state.phase,resumeAvailable:state.resumeAvailable===true}}

export function loginPage(target,url){
  if(!target)return false
  try{
    const u=new URL(url)
    return !u.username&&!u.password&&u.origin===target.origin&&
      (target.oj==='ybt'?u.pathname==='/login0.php':target.oj==='cf'?u.pathname==='/enter':target.oj==='at'?u.pathname==='/login':false)
  }catch{return false}
}
export function canResumeJob(state,entry,now=Date.now()){
  return !!(state&&entry&&['login','verification'].includes(state.phase)&&
    state.expires>=now&&entry.expires>=now&&entry.state==='ready'&&entry.confirmed===true&&
    (state.resumeCount||0)<2&&(!state.resumedAt||now-state.resumedAt>=10000)&&
    allowedPage(state.target,entry.destination))
}
