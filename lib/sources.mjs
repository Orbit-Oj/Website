import {check,validHandle} from './core.mjs'
const cfVerdicts={OK:'AC',WRONG_ANSWER:'WA',TIME_LIMIT_EXCEEDED:'TLE',MEMORY_LIMIT_EXCEEDED:'MLE',COMPILATION_ERROR:'CE',RUNTIME_ERROR:'RE'}
export async function fetchRows(oj,handle,cursor=0,fetcher=fetch){
  validHandle(oj,handle)
  if(oj==='ybt')throw Error('一本通只接受已核验归属的授权记录文件，不支持自动查询')
  if(oj==='lg')throw Error('洛谷仅接受本人提供或获准读取的元数据文件')
  const cf=oj==='cf'
  const url=cf?new URL('https://codeforces.com/api/user.status'):new URL('https://kenkoooo.com/atcoder/atcoder-api/v3/user/submissions')
  url.search=new URLSearchParams(cf?{handle,from:String(cursor||1),count:'250'}:{user:handle,from_second:String(cursor)})
  const resp=await fetcher(url,{redirect:'error',signal:AbortSignal.timeout(18000)})
  check(resp.ok,'数据源暂时不可用')
  const data=await resp.json()
  const records=cf?data.result:data
  check(Array.isArray(records)&&records.length<=(cf?250:500),'无法校验原站响应')
  const eq=x=>typeof x==='string'&&x.toLowerCase()===handle.toLowerCase()
  const rows=[]
  for(const x of records){
    if(cf){
      if(!x.author?.members?.some(m=>eq(m.handle))||x.author.members.length!==1||!x.contestId||!x.problem?.index)continue
      rows.push({rid:x.id,task:'CF'+x.contestId+x.problem.index,contest:x.contestId,result:cfVerdicts[x.verdict]||x.verdict||'WAIT',
        language:x.programmingLanguage,time:new Date(x.creationTimeSeconds*1000).toISOString()})
    }else{
      if(!eq(x.user_id))continue
      rows.push({rid:x.id,task:x.problem_id,contest:x.contest_id,result:x.result||'WAIT',language:x.language,
        time:new Date(x.epoch_second*1000).toISOString(),score:x.point})
    }
  }
  let next=null
  if(cf&&records.length===250)next=(cursor||1)+250
  if(!cf&&records.length===500){
    const t=Math.max(...records.map(x=>x.epoch_second))
    next=t>cursor?t:t+1
  }
  return {rows,next}
}
