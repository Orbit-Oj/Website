const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const {chromium}=require('playwright-core')
const html=readFileSync(process.env.ORBIT_PREVIEW), index=readFileSync(process.env.ORBIT_PUBLIC_INDEX)
const origin='https://orbit-oj-auth-lab.pages.dev'
;(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROME,headless:true})
 try{
  for(const [width,eligible,pick] of [[360,true,'开启加速'],[1280,true,'暂不开启'],[1280,false,null]]){
   const c=await b.newContext({viewport:{width,height:850},serviceWorkers:'block'})
   let hintCalls=0,indexHits=0
   await c.route('https://**/*',async route=>{
    const {origin:host,pathname}=new URL(route.request().url())
    if(host!==origin)return route.fulfill({status:404,body:''})
    if(pathname==='/app')return route.fulfill({contentType:'text/html; charset=utf-8',body:html})
    if(pathname==='/api/network-hint'){hintCalls++;return route.fulfill({json:{offer:eligible}})}
    if(pathname==='/public-index.bin'){indexHits++;return route.fulfill({body:index})}
    return route.fulfill({status:401,json:{error:'signed_out'}})
   })
   const p=await c.newPage();p.setDefaultTimeout(7500)
   await p.goto(origin+'/app')
   if(pick)await p.getByRole('button',{name:pick,exact:true}).click()
   if(pick==='开启加速'){
    await p.getByText(/进题库时才加载完整索引/).waitFor()
    assert.equal(indexHits,0)
    await p.getByRole('button',{name:'进入题库',exact:true}).click()
    await p.waitForFunction(()=>document.querySelector('#total')?.textContent?.includes('全部')||!document.getElementById('orbit-catalog-status')?.textContent?.includes('后台加载'))
    assert.equal(indexHits,1)
    await p.reload()
    await p.getByText(/进题库时才加载完整索引/).waitFor()
    assert.equal(indexHits,1)
   }else{
    await p.waitForFunction(()=>!!localStorage.getItem('orbit.network-choice.v1'))
    await p.waitForFunction(()=>performance.getEntriesByName(location.origin+'/public-index.bin').length>0)
    assert.equal(await p.getByRole('heading',{name:'要开启网络加速吗？'}).count(),0)
    assert.equal(indexHits,1)
   }
   assert.equal(hintCalls,1)
   await c.close()
  }
  console.log('Domestic hint and both opt-in/decline modes; non-CN no prompt; index deferral and choice persistence.')
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
