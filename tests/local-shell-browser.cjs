const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const {createServer}=require('node:https')
const {chromium}=require('playwright-core')
;(async()=>{
 const app=readFileSync(process.env.ORBIT_PREVIEW), sw=readFileSync(process.env.ORBIT_LOCAL_SW), idx=readFileSync(process.env.ORBIT_PUBLIC_INDEX)
 const me={id:'42',login:'fixture-member',role:'member'}
 const calls={app:0,publicShell:0,profile:0,index:0}
 const server=createServer({key:readFileSync(process.env.ORBIT_TEST_TLS_KEY),cert:readFileSync(process.env.ORBIT_TEST_TLS_CERT)},(req,res)=>{
   const send=(type,body,more={})=>{res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store',...more});res.end(body)}
   const json=body=>send('application/json',JSON.stringify(body))
   if(req.url==='/app'){calls.app++;return send('text/html; charset=utf-8',app)}
   if(req.url==='/app-shell.html'){
     calls.publicShell++
     if(req.headers.cookie){res.writeHead(400);return res.end()}
     return send('text/html; charset=utf-8',app,{'X-Orbit-Public-Shell':'v1'})
   }
   if(req.url==='/app-cache-sw.js')return send('text/javascript; charset=utf-8',sw,{'Service-Worker-Allowed':'/app'})
   if(req.url==='/public-index.bin'){calls.index++;return send('application/octet-stream',idx)}
   if(req.url==='/api/oj/profile'){calls.profile++;return json({me,roster:{members:[me]}})}
   if(req.url==='/api/oj/records')return json({records:{}})
   if(req.url==='/api/me')return json({login:me.login,role:me.role,submissionsWrite:true})
   res.writeHead(404);res.end()
 })
 await new Promise(r=>server.listen(0,'127.0.0.1',r))
 const origin='https://127.0.0.1:'+server.address().port
 let browser
 try{
  browser=await chromium.launch({executablePath:process.env.CHROME,headless:true,args:['--ignore-certificate-errors']})
  const c=await browser.newContext({viewport:{width:360,height:800},ignoreHTTPSErrors:true})
  const p=await c.newPage();p.setDefaultTimeout(7500)
  async function search(){
    await p.locator('[data-a="drawer"]:visible').click()
    await p.locator('#side .nav[data-a="nav:bank"]').click()
    await p.getByRole('textbox',{name:'搜索题目',exact:true}).fill('P1001')
    await p.getByRole('button',{name:/P1001 A\+B Problem/}).waitFor()
  }
  await p.goto(origin+'/app');await search()
  await p.waitForFunction(()=>navigator.serviceWorker.controller!==null)
  await p.getByText('fixture-member',{exact:true}).first().waitFor({state:'attached'})
  assert.equal(calls.app,1);assert.equal(calls.publicShell,1);assert.equal(calls.index,1)
  await c.setOffline(true)
  const response=await p.reload()
  assert.ok(response.fromServiceWorker())
  await search()
  await p.getByText(/已打开本地页面，暂时无法确认登录/).waitFor()
  assert.equal(await p.getByText('fixture-member',{exact:true}).count(),0)
  assert.equal(await p.locator('#side [data-a="nav:mail"]').count(),0)
  assert.equal(calls.app,1);assert.equal(calls.index,1)
  const shellCache=await p.evaluate(async()=>{
    const names=(await caches.keys()).filter(x=>x.startsWith('orbit-oauth-public-shell/'))
    return (await (await caches.open(names[0])).keys()).map(x=>new URL(x.url).pathname)
  })
  assert.deepEqual(shellCache,['/app-shell.html'])
  const prior=calls.profile
  await c.setOffline(false)
  await p.getByText('fixture-member',{exact:true}).first().waitFor({state:'attached'})
  assert.ok(calls.profile>prior)
  console.log('Offline reload opens public shell and index; private UI only returns after online verification.')
 }finally{if(browser)await browser.close();await new Promise(r=>server.close(r))}
})().catch(e=>{console.error(e);process.exitCode=1})
