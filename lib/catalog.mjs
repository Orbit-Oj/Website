import {check,hash} from './core.mjs'
import {normalizeProblem} from './github.mjs'

export const lgLevels=['暂无评定','入门','普及-','普及','普及+/提高-','提高','提高+/省选-','省选/NOI-','NOI/NOI+/CTS']
// Luogu public ProblemDifficulty UI colors, in official exported tier order.
const luoguTierTones=['lg-gray','lg-red','lg-orange','lg-yellow','lg-green','lg-cyan','lg-blue','lg-purple','lg-black']
export function luoguDifficultyTone(level){
  const key=String(level??'').normalize('NFKC').replace(/[−–]/g,'-').trim()
  return luoguTierTones[lgLevels.indexOf(key)]||luoguTierTones[0]
}
const fold=s=>String(s).normalize('NFKC').toLowerCase().trim()
const compact=s=>fold(s).replace(/[\s_.#:/\\-]+/g,'')
export function acwingNumber(value){
  const q=fold(value)
  return /^(?:acwing|acw)\s*[-#:]?\s*([1-9]\d{0,8})$/.exec(q)?.[1]||
    /^(?:https:\/\/)?(?:www\.)?acwing\.com\/problem\/content\/([1-9]\d{0,8})\/?$/.exec(q)?.[1]||null
}
export function problemKey(value){
  const acw=acwingNumber(value)
  if(acw)return 'acw'+acw
  let q=fold(value),m
  if(q==='acwing')q='acw'
  if((m=q.match(/^(?:https?:\/\/)?(?:www\.)?codeforces\.com\/(?:problemset\/problem\/(\d+)\/|contest\/(\d+)\/problem\/)([\w.-]+)/)))q='cf'+(m[1]||m[2])+m[3]
  else if((m=q.match(/^(?:https?:\/\/)?(?:www\.)?luogu\.com(?:\.cn)?\/problem\/(?:solution\/)?([\w.-]+)/)))q=m[1]
  else if((m=q.match(/^(?:https?:\/\/)?(?:www\.)?luogu\.com(?:\.cn)?\/problemnew\/show\/(p\d+)\/?(?:[?#].*)?$/)))q=m[1]
  else if((m=q.match(/^(?:https?:\/\/)?atcoder\.jp\/contests\/[\w.-]+\/tasks\/([\w.-]+)/)))q=m[1]
  else if((m=q.match(/^(?:https?:\/\/)?bas\.ssoier\.cn\/problem_show\.php\?pid=(3\d{3})$/)))q='ybtb'+m[1]
  else if((m=q.match(/^(?:https?:\/\/)?ybt\.ssoier\.cn\/problem_show\.php\?pid=(\d+)$/)))q='ybt'+m[1]
  else if((m=q.match(/^(?:一本通|ybt)\s*[-#:]?\s*(\d+)$/)))q='ybt'+m[1]
  return compact(q).replace(/^(?:洛谷|luogu|lg)(?=[bp]\d)/,'')
    .replace(/^(?:codeforces|cf)p?(?=\d)/,'cf').replace(/^(\d+[a-z]\d*)$/,'cf$1')
    .replace(/^atcoder(?=[a-z])/,'at')
}

const bankPlatformOrder=new Map(['orbit','lg','cf','at','ybt','acw'].map((oj,i)=>[oj,i]))
const problemIdCollator=new Intl.Collator('en',{numeric:true,sensitivity:'base'})
// Keep the main Luogu problem series together, with the beginner series next.
const luoguSeriesRank=id=>/^P[0-9]/i.test(id)?0:/^B[0-9]/i.test(id)?1:2
function compareBankProblems(a,b){
  const platform=(bankPlatformOrder.get(a.oj)??99)-(bankPlatformOrder.get(b.oj)??99)
  if(platform)return platform
  if(a.oj==='lg'&&b.oj==='lg'){
    const series=luoguSeriesRank(a.id)-luoguSeriesRank(b.id)
    if(series)return series
  }
  return problemIdCollator.compare(a.id,b.id)||(a.id<b.id?-1:a.id>b.id?1:0)
}

// Keep identity separate from search spelling. A contest alias can match multiple distinct tasks.
export function makeSearch(items){
  const exact=new Map(),byId=new Map(),numbers=new Map(),rounds=new Map(),rows=[]
  for(const x of items){
    const id=fold(x.id)
    byId.set(id,x)
    const number=({lg:/^[bp](\d+)$/,orbit:/^o(\d+)$/,ybt:/^ybt(\d+)$/,acw:/^acw(\d+)$/})[x.oj]?.exec(id)?.[1]
    const round=x.oj==='cf'?/^cf(\d+)[a-z]/.exec(id)?.[1]:null
    const key=number||round
    if(key){
      const map=number?numbers:rounds
      if(!map.has(key))map.set(key,[])
      map.get(key).push(x)
    }
    // The YBT beginner series has a distinct canonical sequence and may also
    // carry recorded source PIDs as YBTB aliases; use real entries, not offsets.
    if(x.oj==='ybt'&&/^ybtb\d+$/.test(id)){
      const beginnerNumbers=new Set([id,...x.aliases||[]].map(a=>/^ybtb(\d+)$/.exec(fold(a))?.[1]).filter(Boolean))
      for(const n of beginnerNumbers){
        if(!numbers.has(n))numbers.set(n,[])
        numbers.get(n).push(x)
      }
    }
    const keys=new Set()
    for(const id of [x.id,...x.aliases||[]]){
      const key=compact(id)
      keys.add(key)
      if(x.oj==='at')keys.add('at'+key)
    }
    for(const k of keys){
      const prior=exact.get(k)
      if(!prior)exact.set(k,x)
      else if(Array.isArray(prior))prior.push(x)
      else exact.set(k,[prior,x])
    }
    rows.push({item:x,keys:[...keys],text:fold([x.title,...x.tags].join(' '))})
  }
  function nativeId(q){
    // Task slugs are authoritative. In older ARC rounds C can mean task "_a" on the scoreboard.
    const slug=q.match(/^(?:https?:\/\/)?atcoder\.jp\/contests\/[\w.-]+\/tasks\/([\w.-]+)/)?.[1]
    return byId.get(slug||q)||byId.get(q.replace(/^(?:atcoder|at)[\s_:#-]+/,''))
  }
  const matching=k=>{
    const hit=exact.get(k)
    return !hit?[]:Array.isArray(hit)?hit:[hit]
  }
  const numeric=q=>/^\d{1,10}$/.test(q)
  const numberMatches=q=>[...(numbers.get(q)||[]),...(rounds.get(q)||[])].sort((a,b)=>Number(a.oj==='cf')-Number(b.oj==='cf')||compareBankProblems(a,b))
  let ordered
  const search={
    browse(query){
      if(fold(query))return search.find(query)
      return ordered??=items.slice().sort(compareBankProblems)
    },
    get(id){
      const q=fold(id),native=nativeId(q)
      if(native)return native
      const hit=numeric(q)?numberMatches(q):matching(problemKey(q))
      return hit.length===1?hit[0]:undefined
    },
    find(query){
      const q=fold(query)
      if(!q)return items
      const native=nativeId(q)
      if(native)return [native]
      if(numeric(q)){
        const hits=numberMatches(q)
        if(hits.length)return hits
      }
      const k=problemKey(q),matched=matching(k)
      if(matched.length>1){
        // Prefer the displayed contest letter for short forms like ARC059C. Keep other candidates.
        const rank=x=>Number(x.aliases?.some(a=>compact(a)===k||'at'+compact(a)===k)===true)
        return [...matched].sort((a,b)=>rank(b)-rank(a))
      }
      if(matched.length)return matched
      const prefix=[],other=[]
      for(const r of rows){
        if(k&&r.keys.some(key=>key.startsWith(k)))prefix.push(r.item)
        else if(r.text.includes(q)||k&&r.keys.some(key=>key.includes(k)))other.push(r.item)
      }
      return prefix.concat(other)
    }
  }
  return search
}

export async function inflateCatalog(manifest,load,previous){
  check(Array.isArray(manifest.items),'题库清单格式无效')
  if(!manifest.version||manifest.version===1)return {items:manifest.items.map(normalizeProblem)}
  check(manifest.version===2&&Array.isArray(manifest.parts)&&manifest.parts.length<=64,'不支持当前题库版本')
  const version=await hash(JSON.stringify(manifest))
  if(previous?.version===version)return previous
  const chunks=[],queue=manifest.parts.entries()
  async function worker(){
    for(const [i,part] of queue){
      check(/^catalog\/(?:cf|lg|at|ybt|acw)-\d+\.json\.gz$/.test(part.file),'题库文件路径不正确')
      const buffer=await load(part.file)
      check(await hash(buffer)===part.sha256,'题库正在更新或下载不完整，请稍后重试')
      const stream=new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'))
      const arr=await new Response(stream).json()
      check(Array.isArray(arr)&&arr.length===part.count,'分片题量不匹配')
      chunks[i]=arr.map(normalizeProblem)
    }
  }
  await Promise.all([worker(),worker(),worker()])
  const items=manifest.items.map(normalizeProblem).concat(...chunks)
  check(items.length===manifest.count&&new Set(items.map(x=>x.id.toLowerCase())).size===items.length,'题库总数不匹配或有重复编号')
  return {version,items}
}

export function localProblem(input){
  let row=input
  if(input.pid){
    const {pid,title,difficulty,tags,description,background,inputFormat,outputFormat,hint,samples}=input
    check(/^[BP]\d+$/.test(pid)&&Number.isInteger(difficulty)&&lgLevels[difficulty],'洛谷题号或难度无效')
    row={oj:'lg',id:pid,title,level:lgLevels[difficulty],tags:tags.map(t=>t.trim()),
      url:'https://www.luogu.com.cn/problem/'+pid,solutionUrl:'https://www.luogu.com.cn/problem/solution/'+pid,
      detail:description||background||samples?.length?{body:description,background,input:inputFormat,output:outputFormat,hint,samples:samples||[]}:null}
  }
  // Local data cannot reference authenticated files or pass arbitrary metadata to the app.
  const {id,oj,title,level,tags,url,solutionUrl,detail,solution,aliases}=row
  const item=normalizeProblem({id,oj,title,level,tags,url,solutionUrl,detail,solution,aliases})
  if(item.detail){
    check(typeof item.detail==='object'&&!Array.isArray(item.detail),'题面格式无效')
    const examples=item.detail.samples||[]
    check(Array.isArray(examples)&&examples.every(pair=>Array.isArray(pair)&&pair.length===2&&pair.every(s=>typeof s==='string')),'样例格式无效 '+id)
  }
  return item
}

export async function* packRows(stream,name){
  const filename=name.toLowerCase().replace(/\.gz$/,'')
  if(name.toLowerCase().endsWith('.gz')){
    check(typeof DecompressionStream==='function','请升级浏览器以支持 gzip')
    stream=stream.pipeThrough(new DecompressionStream('gzip'))
  }
  const lines=/\.(ndjson|jsonl)$/.test(filename)
  check(lines||filename.endsWith('.json'),'请选择 JSON、NDJSON 或 JSONL 文件')
  let prefix='',size=0
  const reader=stream.pipeThrough(new TextDecoderStream('utf-8',{fatal:true})).getReader()
  try{
    while(true){
      const {done,value}=await reader.read()
      if(done)break
      size+=value.length
      check(size<=(lines?600e6:24e6),'题包过大，请改用分行 NDJSON')
      prefix+=value
      if(lines){
        const parts=prefix.split('\n')
        prefix=parts.pop()
        check(prefix.length<8e6,'单题内容过大')
        for(const line of parts)if(line.trim())yield localProblem(JSON.parse(line))
      }
    }
    if(lines){
      if(prefix.trim())yield localProblem(JSON.parse(prefix))
    }else{
      const raw=JSON.parse(prefix)
      const items=Array.isArray(raw)?raw:raw.items
      check(Array.isArray(items),'JSON 应包含题目数组')
      for(const item of items)yield localProblem(item)
    }
  }finally{await reader.cancel().catch(()=>{})}
}

