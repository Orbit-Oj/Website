const assert=require('node:assert/strict')
const {readFileSync,readdirSync}=require('node:fs')
const {resolve,join}=require('node:path')
const {chromium}=require('playwright-core')
;(async()=>{
 const dir=resolve(process.env.ORBIT_DIST||'auth-v2/dist')
 const app=readFileSync(join(dir,'preview.html'))
 const names=readdirSync(dir).filter(n=>/^statement-renderer-[a-f0-9]{64}\.js$/.test(n))
 assert.equal(names.length,1)
 const renderer=readFileSync(join(dir,names[0]))
 const host='https://orbit-auth-preview.test'
 const statement='**格式标记** $a+b$\n\n<script>window.fixtureInjected=true</script>'
 const item={id:'P1001',oj:'lg',title:'声明题',level:'入门',tags:[],url:'https://www.luogu.com.cn/problem/P1001',detail:{body:statement}}
 const browser=await chromium.launch({executablePath:process.env.CHROME,headless:true,args:['--no-sandbox']})
 try{
  for(const [width,mode] of [[1280,'slow'],[360,'tampered'],[360,'good']]){
   const context=await browser.newContext({viewport:{width,height:820},serviceWorkers:'block'})
   let seen=0,release
   const permit=new Promise(r=>release=r)
   const errors=[]
   const p=await context.newPage()
   p.on('pageerror',e=>errors.push(String(e)))
   p.setDefaultTimeout(7500)
   await context.route('https://**/*',async r=>{
    const url=new URL(r.request().url()),path=url.pathname
    if(url.origin!==host)return r.fulfill({status:404,body:''})
    if(path==='/app')return r.fulfill({contentType:'text/html; charset=utf-8',body:app})
    if(path==='/api/oj/profile')return r.fulfill({status:401,body:''})
    if(path==='/'+names[0]){
     seen++
     if(mode==='slow')await permit
     return r.fulfill({contentType:'text/javascript; charset=utf-8',body:mode==='tampered'&&seen===1?'window.fixtureTampered=true':renderer})
    }
    return r.fulfill({status:404,body:''})
   })
   await p.goto(host+'/app')
   const nav=async k=>{
     if(width===360)await p.locator('[data-a="drawer"]:visible').click()
     await p.locator('#side .nav[data-a="nav:'+k+'"]').click()
   }
   await nav('bank')
   assert.equal(seen,0,'renderer never requested at startup or while browsing bank')
   await p.locator('[data-a="pack"]:visible').click()
   await p.locator('dialog input[name=json]').setInputFiles({name:'fixture.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({items:[item]}))})
   await p.locator('dialog button[type=submit]').click()
   await p.locator('dialog').waitFor({state:'hidden',timeout:15000})
   await p.locator('#q').fill('P1001')
   await p.locator('[data-a="task:P1001"]:visible').first().click()
   if(mode==='slow'){
     await p.getByText('正在加载题面排版，纯文字已可阅读。',{exact:true}).waitFor()
     await p.locator('div.statement-plaintext').filter({hasText:'格式标记'}).waitFor()
     assert.equal(await p.locator('#body script').count(),0)
     release()
   }
   if(mode==='tampered'){
     await p.getByText(/题面排版暂不可用/).waitFor()
     assert.equal(await p.evaluate(()=>window.fixtureTampered),undefined)
     assert.equal(await p.locator('#body .statement-plaintext').count(),1)
     await p.getByRole('button',{name:'重新加载排版'}).click()
   }
   await p.locator('#body strong').getByText('格式标记',{exact:true}).waitFor()
   await p.locator('#body math').waitFor({state:'attached'})
   assert.equal(await p.locator('#body script').count(),0)
   assert.equal(await p.evaluate(()=>window.fixtureInjected),undefined)
   assert.deepEqual(errors,[])
   assert.equal(seen,mode==='tampered'?2:1)
   await context.close()
  }
  console.log('Lazy statement runtime PASS: no cold render request; plain text before fetch, CSP + SRI allows exact build only; retry, Markdown and MathML at 360/1280px.')
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1})
