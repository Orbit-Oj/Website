import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {inflateCatalog,makeSearch} from '../lib/catalog.mjs'
import {normalizeProblem} from '../lib/github.mjs'
import {check} from '../lib/core.mjs'
import {gzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'

const read=p=>readFileSync(new URL(p,import.meta.url),'utf8'),asset=p=>readFileSync(new URL('../public-bank/'+p,import.meta.url))
const packs=read('../app/packs.mjs'),ui=read('../app/ui.mjs')
const cut=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i+1);assert(i>=0&&j>i,a);return s.slice(i,j)}
const helper=cut(packs,'function publicCatalogRetryDelay(','function restorePublicCatalog(){')
const restore=cut(packs,'function restorePublicCatalog(){','\nconst sourceType=')
const assemble=cut(packs,'function assemble(){','\nlet publicCatalogLoad=')
const note=cut(ui,'function catalogGuestNote(){','// A GitHub guest')
const realManifest=JSON.parse(asset('index.json'))
const realTarget='catalog/cf-6.json.gz'
assert(realManifest.parts.some(x=>x.file===realTarget));assert.equal(realManifest.parts.length,30)
const syntheticParts=new Map(Array.from({length:3},(_,i)=>{
  const id='P'+(100000+i)
  const file='catalog/lg-'+i+'.json.gz'
  return [file,gzipSync(JSON.stringify([{id,oj:'lg',title:'Synthetic '+id,level:'入门',tags:[]}]))]
}))
const syntheticManifest={version:2,count:syntheticParts.size,items:[],parts:[...syntheticParts].map(([file,bytes])=>({file,count:1,sha256:createHash('sha256').update(bytes).digest('hex')}))}
const seeds=JSON.parse(read('../app/seeds.json'))
const deferred=()=>{let resolve;const promise=new Promise(r=>{resolve=r});return {promise,resolve}}
const delayOf=Function(helper+'\nreturn publicCatalogRetryDelay')()
test('public shard Retry-After parser honors bounded delay and never retries other statuses',()=>{
 const now=Date.UTC(2027,0,1),d=(status,value)=>delayOf(new Response('',{status,headers:value===undefined?{}:{'Retry-After':value}}),now)
 for(const status of [502,503,504])assert.equal(d(status),650)
 for(const status of [200,400,401,403,404,429,500,501,505])assert.equal(d(status),null)
 assert.equal(d(503,'0'),650);assert.equal(d(503,'1'),1000);assert.equal(d(503,'2'),2000)
 for(const v of ['3','99999999999999999999999999','1.5','-1','junk','2027-01-01','', 'Fri, 01 Jan 2027 00:00:03 GMT'])assert.equal(d(503,v),null,v)
 assert.equal(d(503,'Fri, 01 Jan 2027 00:00:02 GMT'),2000)
 assert.equal(d(503,'Thu, 31 Dec 2026 23:59:59 GMT'),650)
 assert.equal(delayOf(new Response('',{status:503,headers:{'Retry-After':'0','cf-mitigated':'challenge'}}),now),null)
 assert.equal(delayOf(new Response('',{status:503,headers:{'WWW-Authenticate':'fixture'}}),now),null)
 assert.equal(delayOf(new Response('',{status:503,headers:{'Retry-After':'Fri, 01 Jan 2027 00:00:02 GMT','Date':'Thu, 31 Dec 2026 23:59:59 GMT'}}),now),null)

})

const run=Function('config','manifest','readAsset','target','seeds','inflateCatalog','makeSearch','normalizeProblem','check','assert','deferred',String.raw`
return (async()=>{
 // Lexical in-memory responder only. No actual HTTP or browser API is used.
 const location={protocol:'https:',href:'https://catalog-model.test/'},orbitCleanMode=false,orbitHostedFrontDoor=config.hosted!==false,modal={open:false}
 let me=config.member?{}:null,page=config.page||'bank',session=1,routeNumber=1
 let sharedCatalog=null,publicCatalog=null,publicCatalogStatus='idle',taskSearch,localHeaders=[],starterCatalog=null,bankHasLocalLayers=false,bank=[],lastSnapshot,publicCatalogLoad=null
 const events=()=>{const map=new Map();return {addEventListener(type,fn){if(!map.has(type))map.set(type,new Set());map.get(type).add(fn)},removeEventListener(type,fn){map.get(type)?.delete(fn)},emit(type){for(const fn of [...map.get(type)||[]])fn()},count(){return [...map.values()].reduce((n,x)=>n+x.size,0)}}}
 const document={...events(),activeElement:null,hidden:false},window=events()
 const timerReached=deferred(),requests=[],delays=[],timerCallbacks=new Map(),calls=new Map()
 let nextTimer=0
 function setTimeout(fn,delay){const id=++nextTimer;timerCallbacks.set(id,fn);delays.push(delay);timerReached.resolve();return id}
 function clearTimeout(id){timerCallbacks.delete(id)}
 const flushTimer=()=>{for(const [id,fn]of [...timerCallbacks]){timerCallbacks.delete(id);fn()}}
 const local=(_k,v)=>v,readProgress=()=>{},partialPublicBank=()=>false,hasPublicStarter=()=>false,btn=(a,t)=>a+':'+t,orbitCatalogProgress=()=>'',readFastPublicIndex=()=>{throw Error('not static')}
 const state={note:'',total:''},status={innerHTML:''},$=s=>s==='#orbit-catalog-status'?status:null
 const paintStaticGuestCatalog=()=>{state.total=bank.length+' 道';state.note=catalogGuestNote()}
 const render=paintStaticGuestCatalog
 const parts=new Set(manifest.parts.map(p=>p.file)),second='catalog/lg-1.json.gz'
 let attempt=0,manual=false
 const fetch=async(url,opts)=>{
  assert.equal(opts.credentials,'omit');assert.equal(opts.redirect,'error');assert.equal(opts.referrerPolicy,'no-referrer');assert(opts.signal instanceof AbortSignal)
  const u=new URL(url);assert.equal(u.origin,'https://catalog-model.test');const file=u.pathname.split('/public-bank/')[1];assert(file==='index.json'||parts.has(file))
  if(file==='index.json')attempt++
  const n=(calls.get(file)||0)+1;calls.set(file,n)
  const answer=(code,body,headers)=>{requests.push({file,status:code,attempt});return new Response(body,{status:code,headers})}
  if(file==='index.json'){
    if(config.indexFailure&&!manual)return answer(503,'')
    return answer(200,JSON.stringify(manifest))
  }
  if(!manual&&config.multi&&file===second){await timerReached.promise;return answer(503,'')}
  if(!manual&&file===target){
    if(config.timeout){requests.push({file,status:'timeout',attempt});throw new DOMException('fixture timeout','TimeoutError')}
    if(config.corrupt){const b=Buffer.from(readAsset(file));b[0]^=255;return answer(200,b)}
    if(config.status&&(n===1||config.persistent))return answer(config.status,'',{...(config.after===undefined?{}:{'Retry-After':config.after}),...(config.challenge?{'cf-mitigated':'challenge'}:{}),...(config.auth?{'WWW-Authenticate':'fixture'}:{})})
  }
  return answer(200,readAsset(file))
 }
 ${helper}
 ${assemble}
 ${restore}
 ${note}
 assemble()
 const first=restorePublicCatalog(),same=restorePublicCatalog();assert.equal(first,same)
 if(config.wait){
   await timerReached.promise
   if(config.leave){page='outputCompare';routeNumber++}
   if(config.routeOnly)routeNumber++
   if(config.hide){document.hidden=true;document.emit('visibilitychange');document.hidden=false}
   if(config.pageHide)window.emit('pagehide')
   if(config.popstate)window.emit('popstate')
   if(config.identity){session++;me={}}
   if(!config.multi)flushTimer()
 }
 const got=await first
 // No unresolved retry timers or lifecycle listeners may outlive this attempt.
 assert.equal(timerCallbacks.size,0);assert.equal(document.count()+window.count(),0)
 const firstResult={got,status:publicCatalogStatus,total:bank.length,publicCount:publicCatalog?.items.length??0,note:state.note,requests:requests.slice(),delays:delays.slice()}
 if(config.manual){
   manual=true;page='bank';me=null;document.hidden=false
   const result=await restorePublicCatalog()
   return {first:firstResult,manual:{got:result,status:publicCatalogStatus,total:bank.length,requests:requests.filter(x=>x.attempt===2)},all:requests,delays}
 }
 if(got){
   const n=requests.length;assert.equal(await restorePublicCatalog(),true);assert.equal(requests.length,n)
 }
 return {first:firstResult,all:requests,delays}
})()
`)
function model(config,real=false){
 const manifest=real?realManifest:syntheticManifest
 const target=real?realTarget:'catalog/lg-0.json.gz'
 return run(config,manifest,real?asset:p=>syntheticParts.get(p),target,seeds,inflateCatalog,makeSearch,normalizeProblem,check,assert,deferred)
}
test('normal real public index uses exactly 31 requests, one transient real shard adds exactly one',async()=>{
 const normal=await model({},true);assert.equal(normal.first.total,41972);assert.equal(normal.first.publicCount,41964);assert.equal(normal.all.length,31);assert.deepEqual(normal.delays,[])
 const transient=await model({status:503,wait:true,after:'1'},true)
 assert.equal(transient.first.total,41972);assert.equal(transient.first.publicCount,41964);assert.equal(transient.first.status,'ready');assert.equal(transient.all.length,32);assert.deepEqual(transient.delays,[1000])
 for(const file of ['index.json',...realManifest.parts.map(x=>x.file)])assert.equal(transient.all.filter(r=>r.file===file).length,file===realTarget?2:1,file)
 assert.deepEqual(transient.all.filter(r=>r.file===realTarget).map(x=>x.status),[503,200])
})
test('all terminal denial, rate limit, not found, timeout, digest or manifest failures stay failed without retry',async()=>{
 for(const config of [{status:401},{status:403},{status:429},{status:404},{status:500},{status:501},{status:505},{timeout:true},{corrupt:true},{indexFailure:true},{status:503,after:'3'},{status:503,after:'bad'},{status:503,challenge:true},{status:503,auth:true},{status:503,page:'outputCompare'},{status:503,hosted:false},{status:503,member:true}]){
  const x=await model(config)
  assert.equal(x.first.got,false,JSON.stringify(config));assert.equal(x.first.status,'failed');assert.equal(x.first.total,8);assert.equal(x.first.publicCount,0);assert.deepEqual(x.delays,[])
  assert(x.all.filter(r=>r.file==='catalog/lg-0.json.gz').length<=1,JSON.stringify(config))
 }
})
test('the retry budget is shared and terminal failures, page transitions or hidden state cancel pending retry',async()=>{
 for(const config of [{status:502,wait:true,leave:true},{status:503,wait:true,routeOnly:true},{status:504,wait:true,hide:true},{status:503,wait:true,pageHide:true},{status:503,wait:true,popstate:true},{status:503,wait:true,identity:true},{status:503,wait:true,multi:true}]){
   const x=await model(config)
   assert.equal(x.first.status,'failed',JSON.stringify(config));assert.equal(x.first.publicCount,0)
   assert.deepEqual(x.delays,[650]);assert.equal(x.all.filter(r=>r.file==='catalog/lg-0.json.gz').length,1)
 }
 const again=await model({status:503,persistent:true,wait:true});assert.equal(again.first.status,'failed');assert.equal(again.first.total,8);assert.deepEqual(again.delays,[650]);assert.deepEqual(again.all.filter(r=>r.file==='catalog/lg-0.json.gz').map(x=>x.status),[503,503])
 for(const status of [502,504]){const ok=await model({status,wait:true});assert.equal(ok.first.status,'ready');assert.equal(ok.first.total,11);assert.deepEqual(ok.delays,[650])}
})
test('manual retry remains possible after a terminal public directory failure',async()=>{
 const x=await model({status:503,after:'60',manual:true})
 assert.equal(x.first.status,'failed');assert.equal(x.first.total,8);assert.match(x.first.note,/reloadPublic/);assert.deepEqual(x.delays,[])
 assert.equal(x.manual.status,'ready');assert.equal(x.manual.total,11)
 assert.equal(x.manual.requests.filter(r=>r.file==='index.json').length,1)
 assert.equal(x.manual.requests.filter(r=>r.file!=='index.json').length,3)
})
