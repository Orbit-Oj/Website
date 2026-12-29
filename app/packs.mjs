// Authenticated metadata lives in memory only. User-selected statements stay on this device.
let sharedCatalog=null,publicCatalog=null,publicCatalogStatus='idle',taskSearch,localHeaders=[],dbHandle
let starterCatalog=null
const partialPublicBank=()=>orbitCleanMode&&!publicCatalog&&!sharedCatalog
const hasPublicStarter=()=>orbitCleanMode&&fastPublicStarter.length>0
const progressKeys=new Set()
let bankHasLocalLayers=false
function trackProgress(key,value){
  if(/^(?:fav|done|draft)\./.test(key)){
    if(value)progressKeys.add(key)
    else progressKeys.delete(key)
  }
}
function readProgress(){
  progressKeys.clear()
  const prefix=storeKey('')
  try{
    for(const key of Object.keys(localStorage))if(key.startsWith(prefix)){
      const name=key.slice(prefix.length)
      if(/^(?:fav|done|draft)\./.test(name))trackProgress(name,local(name))
    }
  }catch{}
}
window.addEventListener('storage',readProgress)
function assemble(){
  const map=new Map(seeds.map(x=>[x.id,x]))
  if(orbitCleanMode&&starterCatalog===null)starterCatalog={items:fastPublicStarter.map(normalizeProblem)}
  for(const x of (sharedCatalog||publicCatalog||starterCatalog)?.items||[])if(!map.has(x.id))map.set(x.id,x)
  function add(row){
    const x=map.get(row.id)
    if(!x)map.set(row.id,{...row,personalOnly:true})
    else if(x.oj===row.oj&&!seeds.includes(x)){
      map.set(row.id,{...row,...x,
        detail:x.detail||row.detail,solution:x.solution||row.solution,
        localKey:row.localKey||x.localKey,hasBody:row.hasBody||x.hasBody,hasSolution:row.hasSolution||x.hasSolution})
    }
  }
  const localPack=local('pack',[])
  bankHasLocalLayers=localHeaders.length>0||(Array.isArray(localPack)&&localPack.length>0)
  for(const old of Array.isArray(localPack)?localPack:[]){
    try{add(localProblem(old))}catch{}
  }
  for(const row of localHeaders)add(row)
  bank=[...map.values()]
  taskSearch=makeSearch(bank)
  lastSnapshot=undefined
  readProgress()
}
let publicCatalogLoad=null
async function readFastPublicIndex(get){
  // This is the explicitly public artifact, never a protected response. Use a
  // single local entry, validate build digest before reuse, and fall back safely.
  let cache,key
  if(fastPublicIndexSha&&globalThis.caches)try{
    cache=await caches.open('orbit-public-index-v1')
    key=new URL('/public-index.bin',location.origin).href
    const saved=await cache.match(key)
    if(saved?.headers.get('X-Orbit-Public-Index')===fastPublicIndexSha){
      const bytes=await saved.arrayBuffer()
      if(bytes.byteLength<=3500000&&await hash(bytes)===fastPublicIndexSha)return bytes
    }
  }catch{cache=null}
  const bytes=await (await get('/public-index.bin')).arrayBuffer()
  check(bytes.byteLength<=3500000&&(!fastPublicIndexSha||await hash(bytes)===fastPublicIndexSha),'公开索引版本未同步，请稍后重试')
  if(cache&&key)void cache.put(key,new Response(bytes,{headers:{'X-Orbit-Public-Index':fastPublicIndexSha}})).catch(()=>{})
  return bytes
}
// Only one additional request is permitted per normal public guest index load.
// A Retry-After larger than the small budget (or invalid) means do not retry.
function publicCatalogRetryDelay(response,now=Date.now()){
  if(![502,503,504].includes(response.status))return null
  if(response.headers.has('WWW-Authenticate')||response.headers.get('cf-mitigated')?.toLowerCase()==='challenge')return null
  const raw=response.headers.get('Retry-After')
  let delay=650
  if(raw!==null){
    const value=raw.trim()
    if(/^\d+$/.test(value))delay=Number(value)*1000
    else{
      const date=Date.parse(value)
      if(!Number.isFinite(date)||new Date(date).toUTCString()!==value)return null
      delay=Math.max(0,date-now)
      const server=response.headers.get('Date')
      if(server!==null){
        const stamp=Date.parse(server)
        if(!Number.isFinite(stamp)||new Date(stamp).toUTCString()!==server.trim())return null
        delay=Math.max(delay,date-stamp)
      }
    }
    if(!Number.isFinite(delay)||delay>2000)return null
  }
  return Math.max(650,delay)
}
function waitPublicCatalogRetry(delay,valid){
  let timer,finish
  const promise=new Promise(resolve=>{
    const cancel=()=>finish(false)
    const visibility=()=>{if(document.hidden)cancel()}
    finish=ok=>{
      clearTimeout(timer)
      window.removeEventListener('popstate',cancel)
      window.removeEventListener('pagehide',cancel)
      document.removeEventListener('visibilitychange',visibility)
      resolve(ok)
    }
    window.addEventListener('popstate',cancel)
    window.addEventListener('pagehide',cancel)
    document.addEventListener('visibilitychange',visibility)
    timer=setTimeout(()=>finish(valid()),delay)
  })
  return {promise,cancel:()=>finish(false)}
}
function restorePublicCatalog(){
  if(!['http:','https:'].includes(location.protocol)||publicCatalog)return Promise.resolve(!!publicCatalog)
  if(publicCatalogLoad)return publicCatalogLoad
  publicCatalogStatus='loading'
  const note=$('#orbit-catalog-status')
  if(note)note.innerHTML=orbitCatalogProgress()
  publicCatalogLoad=(async()=>{
    let cancelStaticRetry=()=>{}
    try{
      const request=(path,retrying=false)=>fetch(path,{credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',...(orbitCleanMode?{cache:'reload'}:{}),signal:AbortSignal.timeout(retrying?8000:orbitCleanMode?120000:60000)})
      const get=async path=>{
        const res=await request(path)
        check(res.ok,'公开题目索引暂时不可用')
        return res
      }
      if(orbitCleanMode){
        const bytes=await readFastPublicIndex(get)
        const raw=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
        const listing=await new Response(raw).json()
        check(listing?.version===1&&Array.isArray(listing.items)&&listing.items.length<=100000,'公开题目索引格式无效')
        publicCatalog=await inflateCatalog(listing)
      }else{
        const base=new URL('./public-bank/',location.href)
        const ordinaryGuest=orbitHostedFrontDoor&&!me
        let expectedFiles,retrySpent=false,retryStopped=false,pendingRetry=null
        cancelStaticRetry=()=>{retryStopped=true;pendingRetry?.cancel()}
        const mayRetry=()=>ordinaryGuest&&!me&&!modal.open&&!document.hidden&&!retryStopped&&['home','bank','saved'].includes(page)
        const fetchStatic=async path=>{
          check(path==='index.json'||/^catalog\/(?:cf|lg|at|ybt|acw)-\d+\.json\.gz$/.test(path),'非法公开分片')
          const url=new URL(path,base)
          if(!ordinaryGuest)return get(url)
          check(!retryStopped,'公开题目索引暂时不可用')
          try{
            let res=await request(url)
            const delay=!retrySpent&&expectedFiles?.has(path)&&mayRetry()?publicCatalogRetryDelay(res):null
            if(delay!==null){
              retrySpent=true
              const serial=session,route=routeNumber
              const valid=()=>mayRetry()&&session===serial&&routeNumber===route
              pendingRetry=waitPublicCatalogRetry(delay,valid)
              const permitted=await pendingRetry.promise
              pendingRetry=null
              if(permitted&&valid())res=await request(url,true)
            }
            check(res.ok,'公开题目索引暂时不可用')
            return res
          }catch(error){cancelStaticRetry();throw error}
        }
        const index=await (await fetchStatic('index.json')).json()
        // Only manifest-listed, existing static shard paths can be retried.
        if(ordinaryGuest&&index?.version===2&&Array.isArray(index.parts))expectedFiles=new Set(index.parts.map(p=>p.file))
        publicCatalog=await inflateCatalog(index,async file=>(await fetchStatic(file)).arrayBuffer())
      }
      publicCatalogStatus='ready'
    }catch{cancelStaticRetry();publicCatalogStatus='failed'}
    if(!me||orbitCleanMode){
      const search=$('#q'),focused=search&&document.activeElement===search
      const range=focused?[search.selectionStart,search.selectionEnd]:null
      assemble()
      if(!modal.open&&!me&&orbitHostedFrontDoor&&['home','bank','saved'].includes(page)){
        paintStaticGuestCatalog()
      }else if(!modal.open&&['home','bank','saved','user'].includes(page)){
        render()
        if(focused&&$('#q')){$('#q').focus({preventScroll:true});$('#q').setSelectionRange(...range)}
      }else if(!me&&orbitHostedFrontDoor&&modal.open){
        refreshStaticGuestFindProblem()
      }else if(orbitCleanMode){
        const note=$('#orbit-catalog-status')
        if(note)note.innerHTML=orbitCatalogProgress()
        $('#searchEvery')?.dispatchEvent(new Event('input'))
        $('#pickFilter')?.dispatchEvent(new Event('input'))
      }
    }
    return !!publicCatalog
  })().finally(()=>{publicCatalogLoad=null})
  return publicCatalogLoad
}

const sourceType=x=>x.hasBody?'本机题面':x.detail||x.detailFile||x.packet?.detail?'有题面':x.paper?'原卷 PDF':'原站查看'
function openPacks(){
  if(!dbHandle)dbHandle=new Promise((resolve,reject)=>{
    const req=indexedDB.open('orbit-offline-tasks',1)
    req.onupgradeneeded=()=>{
      req.result.createObjectStore('manifest')
      req.result.createObjectStore('text')
    }
    req.onsuccess=()=>resolve(req.result)
    req.onerror=()=>reject(req.error)
  })
  return dbHandle
}
async function getPackValue(store,key){
  const db=await openPacks()
  return new Promise((resolve,reject)=>{
    const read=db.transaction(store).objectStore(store).get(key)
    read.onsuccess=()=>resolve(read.result)
    read.onerror=()=>reject(read.error)
  })
}
async function packHeaders(who){
  try{return await getPackValue('manifest',who)||[]}catch{return []}
}
async function restorePacks(){
  const who=me?.id||'guest',stored=await packHeaders(who)
  if((me?.id||'guest')!==who||!stored.length||localHeaders.length)return
  localHeaders=stored
  assemble()
  if(!modal.open&&['home','bank','saved','user'].includes(page))render()
}
function transactPacks(db,stores,action){
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(stores,'readwrite')
    tx.oncomplete=()=>resolve()
    tx.onabort=()=>reject(tx.error||Error('题包保存中断'))
    action(tx)
  })
}
const luoguExport='https://cdn.luogu.com.cn/problemset-open/latest.ndjson.gz'
async function fetchLuogu(){
  let response
  try{
    response=await fetch(luoguExport,{credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:AbortSignal.timeout(120000)})
    check(response.ok&&response.status===200)
  }catch{throw Error('暂时无法直连洛谷，请下载原文件后选择本机导入。')}
  return {stream:()=>response.body,name:'latest.ndjson'+(response.headers.get('Content-Encoding')==='gzip'?'':'.gz')}
}
async function installPack(file,status){
  const who=me?.id||'guest',nonce=uuid(),db=await openPacks(),entries=new Map()
  let batch=[],line=0
  const guard=()=>check(status.isConnected&&modal.open&&(me?.id||'guest')===who,'导入已中止')
  async function flush(){
    guard()
    await transactPacks(db,['text'],tx=>{
      const store=tx.objectStore('text')
      for(const [key,data] of batch)store.put(data,key)
    })
    batch=[]
    status.textContent='已检查 '+entries.size+' 道题，正在写入本机…'
  }
  try{
    for await(const row of packRows(file.stream(),file.name)){
      line++
      if(entries.has(row.id))continue
      const {detail,solution,...meta}=row
      const localKey=[who,nonce,meta.id]
      entries.set(meta.id,{...meta,localKey,hasBody:!!detail,hasSolution:!!solution})
      check(entries.size<=100000,'单个题包最多 10 万题')
      if(detail||solution)batch.push([localKey,{detail,solution}])
      if(line%150===0)await flush()
    }
    check(entries.size,'题包为空')
    await flush()
    guard()
    status.textContent='正在更新本机索引…'
    // Switch the active index only after parsing and verifying the entire gzip stream.
    let updated
    await transactPacks(db,['manifest','text'],tx=>{
      const index=tx.objectStore('manifest'),textStore=tx.objectStore('text'),read=index.get(who)
      read.onsuccess=()=>{
        const merged=new Map((read.result||[]).map(r=>[r.id,r]))
        for(const [id,meta] of entries){
          const previous=merged.get(id)
          if(previous?.localKey)textStore.delete(previous.localKey)
          merged.set(id,meta)
        }
        updated=[...merged.values()]
        index.put(updated,who)
      }
    })
    if((me?.id||'guest')===who){
      localHeaders=updated
      assemble()
      if(modal.open&&status.isConnected){matchClear();go('bank');toast('本机已导入 '+entries.size+' 道题')}
    }
  }catch(error){
    const range=IDBKeyRange.bound([who,nonce],[who,nonce,[]])
    await transactPacks(db,['text'],tx=>tx.objectStore('text').delete(range)).catch(()=>{})
    status.textContent='已停止，原有题包不变。成功解析 '+line+' 行。'
    throw error
  }
}
function importPack(){
  dialog('导入本地题包',`<p>题面只保存在当前浏览器的${me?'成员':'访客'}空间。相同题号更新本机内容，保留代码和进度。</p>
    <label>导入方式<select name="source"><option value="file">选择本机文件</option><option value="lg">下载洛谷导出包并导入</option></select></label>
    <label id="packFile">题包文件<input type="file" name="json" accept=".json,.ndjson,.jsonl,.gz,application/gzip" required></label>
    <small>支持洛谷 .ndjson.gz、Orbit JSON、JSONL 及压缩包。仅导入有权使用的内容。大文件可分批写入，请保持页面打开。</small>
    <div class="actions">${ext(luoguExport,'下载洛谷文件')}${ext('https://docs.lgapi.cn/open/judge/','数据使用说明')}</div>
    <div id="packStatus" class="sub" role="status">本机已收录 ${localHeaders.length} 道题</div>`,async data=>{
    const status=$('#packStatus'),remote=data.get('source')==='lg'
    status.textContent=remote?'正在从洛谷下载…':'正在验证题包…'
    const file=remote?await fetchLuogu():data.get('json')
    await installPack(file,status)
  },'开始导入')
  const select=$('#modal [name=source]')
  select.onchange=()=>{
    const remote=select.value==='lg'
    $('#packFile').hidden=remote
    $('#packFile input').required=!remote
  }
}
function paperBlock(p){
  if(p.provider)return `<div class="panel space"><h3>${h(p.provider)} 原卷 · 第 ${p.page} 页</h3>
    <div class="actions" id="paperActions">${btn('paper','读取原卷','dl','primary')}${ext(p.source,'原站题目')}</div></div>`
  return `<div class="panel space"><h3>CCF 原卷 · 第 ${p.page} 页</h3>
    <div class="actions" id="paperActions">${btn('paper','读取原卷','dl','primary')}${ext(p.source,'CCF 资料页')}</div>
    <small>中国计算机学会（CCF）· 原卷未修改 · <a href="https://creativecommons.org/licenses/by-nc/4.0/" target="_blank" rel="noopener noreferrer">CC BY-NC 4.0</a></small></div>`
}
async function fetchPublicPaper(path){
  check(/^problems\/ccf\/(?:day[12]|CSP-[JS]2-2025|NOIP2025)\.pdf$/.test(path),'公开原卷路径无效')
  const res=await fetch(new URL('./public-bank/'+path,location.href),{credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:AbortSignal.timeout(60000)})
  check(res.ok,'公开原卷暂不可用')
  return res.arrayBuffer()
}
async function loadPaper(){
  const paper=itemOf(active)?.paper,box=$('#paperActions')
  check(paper&&box&&(me||!paper.provider&&publicCatalog),'试卷暂不可用')
  const button=box.querySelector('button')
  button.disabled=true;button.textContent='正在读取…'
  try{
    const buf=me?await (orbitV2Reader?orbitV2Reader.catalogFile(paper.file):databaseFile(token,paper.file)):await fetchPublicPaper(paper.file)
    check(await hash(buf)===paper.sha256,'试卷校验失败，请同步题库后重试')
    if(!box.isConnected)return
    const link=URL.createObjectURL(new Blob([buf],{type:'application/pdf'}))
    box.innerHTML=ext(link+'#page='+paper.page,'打开原卷')+`<a class="btn" href="${h(link)}" download="${h(paper.file.split('/').pop())}">保存 PDF</a>`+ext(paper.source,paper.provider?'原站题目':'CCF 资料页')
    const release=new MutationObserver(()=>{
      if(!box.isConnected){
        URL.revokeObjectURL(link)
        release.disconnect()
      }
    })
    release.observe(root,{childList:true,subtree:true})
  }finally{button.disabled=false;button.textContent='读取原卷'}
}
async function problemContent(x,part){
  const el=$('#body'),isSol=part==='1',key=isSol?'solution':'detail'
  let value=x[key],tip='',remote=x
  if(x.localKey&&(isSol?x.hasSolution:x.hasBody)){
    el.textContent='正在读取本机题包…'
    try{value=(await getPackValue('text',x.localKey))?.[key]||value}
    catch{tip='本机题包暂时无法读取。'}
  }
  if(!el.isConnected)return
  if(!value&&orbitCleanMode&&me&&!x.personalOnly&&!seeds.includes(x)&&!x.packet&&!['orbit','acw'].includes(x.oj)&&!sharedCatalog){
    el.textContent=isSol?'正在查找题解…':'正在读取题面…'
    const s=session,who=me.id
    try{
      remote=await orbitV2Reader.lookupProblem(x.id,x.oj)||x
      if(!el.isConnected||s!==session||me?.id!==who)return
      value=remote[key]
    }catch{tip='题面暂未读到。可在原站查看，或重试。'}
  }
  if(!el.isConnected)return
  if(!value&&me&&remote.packet?.[key]){

    el.textContent='正在读取小组题包…'
    try{
      const raw=await (orbitV2Reader?orbitV2Reader.catalogFile(remote.packet.file):databaseFile(token,remote.packet.file))
      check(await hash(raw)===remote.packet.sha256,'小组题包未通过校验')
      const stream=new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))
      const group=await new Response(stream).json()
      check(Object.hasOwn(group,x.id))
      value=group[x.id][key]
      if(!orbitCleanMode||sharedCatalog)x[key]=value
    }catch{tip='小组题包暂时不可用。可在原站查看，或重试。'}
  }
  if(!el.isConnected)return
  if(!value&&me&&!orbitReadPreview&&x[key+'File']){
    el.textContent='正在读取私库…'
    try{value=await content(token,'Database',x[key+'File'],isSol);x[key]=value}
    catch{tip='私库内容暂时不可用。'}
  }
  if(!el.isConnected)return
  if(!isSol)ideSetSamples(el,value)
  const link=isSol?x.solutionUrl||x.url:x.url
  const paper=!isSol&&x.paper?paperBlock(x.paper):''
  if(!value){
    const links=(link?ext(link,isSol&&x.solutionUrl?'在原站看题解':'打开原题'):'')+
      (!isSol&&x.oj==='ybt'&&/^YBTB[1-9]\d*$/.test(x.id)?ext('https://hydro.ac/ybtbas.zip','下载 Hydro 原包'):'')+
      (tip&&orbitCleanMode?btn('part:'+part,'重试读取','sync'):'')+(!isSol&&!x.paper?btn('pack','导入本机题面','plus','tint'):'')
    el.innerHTML=paper+(paper?'':blank('out',isSol?'题解尚未归档':'当前仅收录题目索引',tip+(link?'可直接在原站查看题面，无需登录 Orbit-OJ；编辑器会保留草稿。':'暂无原站地址。'),'<div class="actions center-links">'+links+'</div>'))
    return
  }
  if(isSol){el.innerHTML='<p>'+h(value)+'</p>';return}
  const show=note=>{
    el.innerHTML=paper+note+renderStatement(x,value)+(link?'<div class="actions space">'+ext(link,'打开原题')+'</div>':'')
  }
  if(orbitStatementBundle&&!orbitMarkdown){
    show('<p class="note space" role="status">正在加载题面排版，纯文字已可阅读。</p>')
    const formatted=await loadStatementRuntime()
    if(!el.isConnected)return
    if(!formatted){
      show('<p class="note space" role="status">题面排版暂不可用，已保留纯文字。 '+btn('part:'+part,'重新加载排版','sync')+'</p>')
      return
    }
  }
  show('')
}
