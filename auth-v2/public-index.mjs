import {readFile,writeFile} from 'node:fs/promises'
import {gunzipSync,gzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
const root=new URL('../public-bank/',import.meta.url)
const read=p=>readFile(new URL(p,root))
const sha=b=>createHash('sha256').update(b).digest('hex')
const fields=['oj','id','title','level','tags','url','solutionUrl','aliases','estimate','paper']
const hosts={at:['atcoder.jp'],cf:['codeforces.com'],lg:['www.luogu.com.cn','www.luogu.com'],ybt:['ybt.ssoier.cn']}
function clean(row){
  if(!Object.hasOwn(hosts,row?.oj)||!Array.isArray(row.tags)||!Array.isArray(row.aliases??[]))throw Error('Invalid public catalog row')
  const result=Object.fromEntries(fields.filter(k=>k!=='paper'&&Object.hasOwn(row,k)).map(k=>[k,row[k]]))
  for(const key of ['url','solutionUrl'])if(Object.hasOwn(result,key)){
    const u=new URL(result[key]);if(u.protocol!=='https:'||!hosts[result.oj].includes(u.host)||u.username||u.password)throw Error('Invalid public catalog link')
  }
  if(row.paper?.file&&/^problems\/ccf\/(?:day[12]|CSP-[JS]2-2025|NOIP2025)\.pdf$/.test(row.paper.file)&&
     /^https:\/\/noi\.ccf\.org\.cn\//.test(row.paper.source)&&/^[a-f0-9]{64}$/.test(row.paper.sha256)&&Number.isSafeInteger(row.paper.page)){
    result.paper=Object.fromEntries(['file','source','sha256','page'].map(k=>[k,row.paper[k]]))
  }
  return result
}
export async function buildFastPublicBank(path){
  const manifest=JSON.parse(await read('index.json'))
  if(manifest.version!==2||!Array.isArray(manifest.parts)||!Array.isArray(manifest.items))throw Error('Invalid public manifest')
  const chunks=await Promise.all(manifest.parts.map(async part=>{
    if(!/^catalog\/(?:at|cf|lg|ybt)-\d+\.json\.gz$/.test(part.file))throw Error('Invalid public catalog filename')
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
  return sha(zipped)
}
