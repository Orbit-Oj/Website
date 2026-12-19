const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const {gunzipSync}=require('node:zlib')
const {chromium}=require('playwright-core')
;(async()=>{
 const app=readFileSync(process.env.ORBIT_PREVIEW), index=readFileSync(process.env.ORBIT_PUBLIC_INDEX)
 const starterLine=app.toString().match(/\nconst fastPublicStarter=([^\r\n]+);\r?\n/)
 assert.ok(starterLine,'test requires production build starter')
 const starterText=starterLine[1].toLowerCase()
 const outside=JSON.parse(gunzipSync(index)).items.find(x=>x.oj==='lg'&&!starterText.includes(x.id.toLowerCase())&&/^P\d{4,5}$/.test(x.id)).id
 const host='https://orbit-auth-preview.test',me={id:'42',login:'fixture-member',role:'member'}
 const b=await chromium.launch({executablePath:process.env.CHROME,headless:true})
 try{
  for(const [width,firstBreak] of [[1280,false],[360,true]]){
   const c=await b.newContext({viewport:{width,height:840},serviceWorkers:'block'})
   let publicHits=0,privateHits=0,release
   const block=new Promise(r=>release=r)
   await c.route('https://**/*',async r=>{
    const url=new URL(r.request().url()),path=url.pathname
    if(url.origin!==host)return r.fulfill({status:404,body:''})
    if(path==='/app')return r.fulfill({contentType:'text/html; charset=utf-8',body:app})
    if(path==='/public-index.bin'){
      if(++publicHits===1){
        await block
        if(firstBreak)return r.fulfill({body:'corrupt index bytes'})
      }
      return r.fulfill({contentType:'application/octet-stream',body:index})
    }
    if(path==='/api/oj/profile')return r.fulfill({json:{me,roster:{members:[me]},capabilities:{submissionsWrite:true}}})
    if(path==='/api/oj/records')return r.fulfill({json:{records:{}}})
    if(path.startsWith('/api/oj/catalog'))privateHits++
    return r.fulfill({status:404,body:''})
   })
   const p=await c.newPage()
   p.setDefaultTimeout(7500)
   await p.goto(host+'/app')
   const note=p.locator('#orbit-catalog-status')
   await note.getByText('快速题库已就绪（部分题目）。 完整公开题库正在后台加载。',{exact:true}).waitFor()
   assert.equal(await p.locator('.stats .ring').count(),0,'no completion percentage over a partial catalog')
   if(width===360)await p.locator('[data-a="drawer"]:visible').click()
   await p.locator('#side .nav[data-a="nav:bank"]').click()
   const q=p.getByRole('textbox',{name:'搜索题目',exact:true})
   await q.fill('P1001')
   await p.getByRole('button',{name:/P1001 A\+B Problem/}).waitFor()
   assert.match(await p.locator('#total').textContent(),/已载入范围/)
   await q.fill(outside)
   await p.getByText('已载入的题目里暂无匹配',{exact:true}).waitFor()
   assert.equal(publicHits,1)
   release()
   if(firstBreak){
    await note.getByRole('button',{name:'重试加载完整题库'}).waitFor()
    await q.fill('CF4A')
    await p.getByRole('button',{name:/CF4A Watermelon/}).waitFor()
    assert.equal(privateHits,0,'corrupt full index must keep starter and not fetch private index')
    await note.getByRole('button',{name:'重试加载完整题库'}).click()
    await q.fill(outside)
   }
   await p.getByRole('button',{name:new RegExp(outside+' ')}).waitFor()
   assert.equal(await q.evaluate(el=>document.activeElement===el),true,'search focus survives full catalog replacement')
   assert.equal(await p.locator('#total').textContent(),'1 道')
   assert.equal(await note.textContent(),'')
   assert.equal(publicHits,firstBreak?2:1)
   assert.equal(privateHits,0)
   await c.close()
  }
  console.log('Starter searchable while network is stalled; corruption preserves starter, retry replaces it; no hidden private catalog traffic.')
 }finally{await b.close()}
})().catch(err=>{console.error(err);process.exitCode=1})
