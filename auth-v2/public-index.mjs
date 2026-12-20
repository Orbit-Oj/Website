import {readFile,writeFile} from 'node:fs/promises'
import {gunzipSync,gzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
const root=new URL('../public-bank/',import.meta.url)
const read=p=>readFile(new URL(p,root))
const sha=b=>createHash('sha256').update(b).digest('hex')
const fields=['oj','id','title','level','tags','url','solutionUrl','aliases','estimate','paper']
const hosts={at:['atcoder.jp'],cf:['codeforces.com'],lg:['www.luogu.com.cn','www.luogu.com'],ybt:['ybt.ssoier.cn','bas.ssoier.cn'],acw:['www.acwing.com']}
function clean(row){
  if(!Object.hasOwn(hosts,row?.oj)||!Array.isArray(row.tags)||!Array.isArray(row.aliases??[]))throw Error('Invalid public catalog row')
  const result=Object.fromEntries(fields.filter(k=>k!=='paper'&&Object.hasOwn(row,k)).map(k=>[k,row[k]]))
  for(const key of ['url','solutionUrl'])if(Object.hasOwn(result,key)){
    const u=new URL(result[key]);if(u.protocol!=='https:'||!hosts[result.oj].includes(u.host)||u.username||u.password)throw Error('Invalid public catalog link')
  }
  if(row.oj==='acw'&&(!/^ACW[1-9]\d{0,8}$/.test(row.id)||result.url!=='https://www.acwing.com/problem/content/'+row.id.slice(3)+'/'||result.solutionUrl))throw Error('Invalid AcWing link')
  if(row.paper?.file&&/^problems\/ccf\/(?:day[12]|CSP-[JS]2-2025|NOIP2025)\.pdf$/.test(row.paper.file)&&
     /^https:\/\/noi\.ccf\.org\.cn\//.test(row.paper.source)&&/^[a-f0-9]{64}$/.test(row.paper.sha256)&&Number.isSafeInteger(row.paper.page)){
    result.paper=Object.fromEntries(['file','source','sha256','page'].map(k=>[k,row.paper[k]]))
  }
  return result
}
// The starter is deliberately part of the public app shell: it works with
// zero extra requests and is covered by the shell's build-time script hash.
const starterOrder=['lg','cf','at','ybt','acw']
const starterReserved=new Set(['P1001','P3374','P3805','P4779','P10086','CF4A','CF71A','CF580A','abc350_f','YBT1000'])
const starterBudget=19*1024, starterRawBudget=96*1024
const inline=items=>JSON.stringify(items).replace(/</g,'\\u003c')
function starterCandidates(rows,oj){
  // Take the curated exercises at the beginning of each judge, then spread
  // the remainder across common difficulty groups. Keep full, true metadata.
  const source=rows.filter(x=>x.oj===oj&&!x.paper)
  const front=source.filter(x=>starterReserved.has(x.id))
  const ids=new Set(front.map(x=>x.id))
  const first=source.filter(x=>!ids.has(x.id)).slice(0,20)
  for(const x of first)ids.add(x.id)
  const groups=new Map()
  for(const x of source){
    if(ids.has(x.id))continue
    // AtCoder positions after H are less useful as starter examples.
    const group=oj==='at'&&!/^[A-H]$/.test(x.level)?'other':String(x.level??'')
    if(!groups.has(group))groups.set(group,[])
    groups.get(group).push(x)
  }
  const spread=[], values=[...groups.values()]
  for(let n=0;n<200;n++)for(const g of values)if(g[n])spread.push(g[n])
  return front.concat(first,spread)
}
export function buildPublicStarter(rows){
  const groups=starterOrder.map(oj=>starterCandidates(rows,oj))
  let chosen=[]
  for(let n=0;n<250;n++){
    const layer=groups.map(g=>g[n]).filter(Boolean)
    if(!layer.length)break
    const next=chosen.concat(layer),serialized=inline(next)
    if(Buffer.byteLength(serialized)>starterRawBudget||gzipSync(serialized).length>starterBudget)break
    chosen=next
  }
  if(groups.some(g=>g.length&&!chosen.some(x=>x.oj===g[0].oj))||
    rows.some(x=>starterReserved.has(x.id)&&!x.paper&&!chosen.includes(x)))throw Error('Public starter missing required exercises')
  return inline(chosen)
}
export async function buildFastPublicBank(path){
  const manifest=JSON.parse(await read('index.json'))
  if(manifest.version!==2||!Array.isArray(manifest.parts)||!Array.isArray(manifest.items))throw Error('Invalid public manifest')
  const chunks=await Promise.all(manifest.parts.map(async part=>{
    if(!/^catalog\/(?:at|cf|lg|ybt|acw)-\d+\.json\.gz$/.test(part.file))throw Error('Invalid public catalog filename')
    const raw=await read(part.file)
    if(sha(raw)!==part.sha256)throw Error('Public metadata hash mismatch')
    const rows=JSON.parse(gunzipSync(raw))
    if(rows.length!==part.count)throw Error('Public metadata count mismatch')
    return rows
  }))
  const items=manifest.items.concat(...chunks).map(clean)
  if(items.length!==manifest.count||new Set(items.map(x=>x.id.toLowerCase())).size!==items.length)throw Error('Invalid public metadata inventory')
  const zipped=gzipSync(JSON.stringify({version:1,items}))
  await writeFile(path,zipped)
  console.log('Fast public index: '+items.length+' metadata rows, '+zipped.length+' bytes')
  const starter=buildPublicStarter(items)
  console.log('Public starter: '+JSON.parse(starter).length+' metadata rows, '+gzipSync(starter).length+' gzip bytes embedded')
  return {digest:sha(zipped),starter}
}
