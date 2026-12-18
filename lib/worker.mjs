import {readFile,mkdir,writeFile} from 'node:fs/promises'
import {execFileSync} from 'node:child_process'
import {dirname} from 'node:path'
import {pathToFileURL} from 'node:url'
import {applyRequest,check,unpack} from './core.mjs'
import {fetchRows} from './sources.mjs'
export function parseEvent(e,repo){
  check(['Orbit-Oj/Mail','Orbit-Oj/Submissions'].includes(repo)&&e.repository.full_name===repo&&e.repository.private===true,'需要小组私有仓库')
  check(e.action==='opened'&&e.issue.title==='[Orbit] request v1'&&!e.issue.pull_request&&e.sender.type==='User'&&
    e.sender.id===e.issue.user.id&&Number.isSafeInteger(e.sender.id)&&Number.isSafeInteger(e.issue.number),'事件不受支持')
  return {scope:repo.split('/')[1],actor:String(e.sender.id),req:unpack(e.issue.body.trim())}
}
const git=(...args)=>execFileSync('git',args,{stdio:['ignore','pipe','pipe'],encoding:'utf8'}).trim()
const json=async file=>JSON.parse(await readFile(file,'utf8'))
export async function transact(input,getRows=fetchRows){
  const now=new Date().toISOString()
  let cached
  for(let tries=0;tries<6;tries++){
    git('fetch','--quiet','origin','refs/heads/main')
    git('switch','--quiet','--detach','FETCH_HEAD')
    const result=await applyRequest({...input,roster:await json('members.json'),state:await json('data/state.json'),
      now,fetchRows:(...args)=>cached??=getRows(...args)})
    if(result.duplicate)return result.summary
    for(const [path,data] of Object.entries(result.files)){
      await mkdir(dirname(path),{recursive:true})
      await writeFile(path,data,'utf8')
    }
    git('add','--',...Object.keys(result.files))
    git('-c','user.name=orbit-writer[bot]','-c','user.email=41898282+github-actions[bot]@users.noreply.github.com','commit','-qm',input.req.op+' '+input.req.id)
    try{
      git('push','origin','HEAD:refs/heads/main')
      return result.summary
    }catch{
      await new Promise(resolve=>setTimeout(resolve,300*(tries+1)+Math.random()*800))
    }
  }
  throw Error('写入冲突')
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const repo=process.env.GITHUB_REPOSITORY
  check(process.env.GITHUB_ACTIONS==='true'&&process.env.GITHUB_EVENT_NAME==='issues')
  const e=await json(process.env.GITHUB_EVENT_PATH)
  let summary
  try{
    summary=await transact(parseEvent(e,repo))
  }catch{
    // Do not echo attacker-controlled bodies, unpublished code or keys into logs.
    process.exitCode=1
    summary='请求未入库。请检查权限、格式、原站状态及版本冲突。'
  }
  const api='https://api.github.com/repos/'+repo+'/issues/'+Number(e.issue.number)
  const headers={Authorization:'Bearer '+process.env.GH_TOKEN,'Content-Type':'application/json'}
  for(const [method,suffix,body] of [['POST','/comments',{body:summary}],['PATCH','',{state:'closed'}]]){
    const response=await fetch(api+suffix,{method,headers,body:JSON.stringify(body),redirect:'error'})
    if(!response.ok)console.warn('回执发送失败',response.status)
  }
}
