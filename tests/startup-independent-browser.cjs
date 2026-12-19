const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const {createServer}=require('node:https')
const {chromium}=require('playwright-core')
;(async()=>{
 const app=readFileSync(process.env.ORBIT_PREVIEW), index=readFileSync(process.env.ORBIT_PUBLIC_INDEX)
 const me={id:'42',login:'fixture-member',role:'member'}
 const waitToRespond=()=>{let release;const hold=new Promise(r=>release=r);return {hold,release}}
 let waits, mode='slow', calls
 function reset(next){
   mode=next;calls={profile:0,me:0,mail:0,records:0}
   waits={profile:waitToRespond(),records:waitToRespond(),mail:waitToRespond()}
 }
 const server=createServer({key:readFileSync(process.env.ORBIT_TEST_TLS_KEY),cert:readFileSync(process.env.ORBIT_TEST_TLS_CERT)},async(req,res)=>{
   const send=(status,type,body)=>{if(res.destroyed)return;res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store'});res.end(body)}
   const json=(status,body)=>send(status,'application/json',JSON.stringify(body))
   if(req.url==='/app')return send(200,'text/html; charset=utf-8',app)
   if(req.url==='/public-index.bin')return send(200,'application/octet-stream',index)
   if(req.url==='/api/oj/profile'){
     calls.profile++
     if(mode==='guest')return json(401,{})
     if(mode==='profile-error'&&calls.profile===1)return json(503,{})
     await waits.profile.hold
     return json(200,{me,roster:{members:[me]},capabilities:{mailPreview:true,submissionsWrite:true}})
   }
   if(req.url==='/api/me'){calls.me++;return json(200,{login:me.login,role:me.role,mailPreview:true,submissionsWrite:true})}
   if(req.url==='/api/oj/records'){
     const first=++calls.records===1
     if(first)await waits.records.hold
     const failed=mode==='slow'&&first
     return json(failed?503:200,{records:{}})
   }
   if(req.url==='/api/oj/mail'){
     const first=++calls.mail===1
     if(first)await waits.mail.hold
     const failed=mode==='mail-error'&&first
     return json(failed?503:200,{keys:{},threads:{},done:{}})
   }
   send(404,'text/plain','not found')
 })
 await new Promise(r=>server.listen(0,'127.0.0.1',r))
 const origin='https://127.0.0.1:'+server.address().port
 let browser
 try{
  browser=await chromium.launch({executablePath:process.env.CHROME,headless:true,args:['--ignore-certificate-errors']})
  for(const [width,testMode] of [[1280,'slow'],[360,'mail-error'],[1280,'profile-error'],[360,'guest']]){
   reset(testMode)
   const context=await browser.newContext({viewport:{width,height:800},ignoreHTTPSErrors:true,serviceWorkers:'block'})
   const p=await context.newPage();p.setDefaultTimeout(7500)
   await p.goto(origin+'/app')
   const nav=async section=>{
     if(width===360)await p.locator('[data-a="drawer"]:visible').click()
     await p.locator('#side .nav[data-a="nav:'+section+'"]').click()
   }
   if(testMode==='guest'){
     await p.getByRole('button',{name:'登录',exact:true}).waitFor()
     await nav('bank')
     await p.getByRole('textbox',{name:'搜索题目',exact:true}).fill('P1001')
     await p.getByRole('button',{name:/P1001 A\+B Problem/}).waitFor()
     assert.equal(calls.records,0);assert.equal(calls.mail,0)
   }else if(testMode==='profile-error'){
     await p.getByText(/暂时无法确认登录/).waitFor()
     assert.equal(calls.records,0);assert.equal(calls.mail,0)
     waits.profile.release();waits.records.release();waits.mail.release()
     await p.getByRole('button',{name:'重新连接'}).click()
     await p.getByRole('heading',{name:/fixture-member.*欢迎回来/}).waitFor()
   }else{
     await p.getByText('正在恢复 GitHub 登录…',{exact:true}).waitFor()
     await nav('bank')
     await p.getByRole('textbox',{name:'搜索题目',exact:true}).fill('P1001')
     await p.getByRole('button',{name:/P1001 A\+B Problem/}).waitFor()
     assert.equal(calls.records,0);assert.equal(calls.mail,0)
     waits.profile.release()
     await p.getByText('fixture-member',{exact:true}).first().waitFor({state:'attached'})
     await nav('logs')
     await p.getByText(/小组数据正在后台加载/).waitFor()
     const recordDone=p.waitForResponse(r=>r.url().endsWith('/api/oj/records'))
     const mailDone=p.waitForResponse(r=>r.url().endsWith('/api/oj/mail'))
     if(testMode==='slow'){
       // Mail becomes usable before the held records endpoint has answered.
       waits.mail.release();assert.equal((await mailDone).status(),200)
       await nav('mail')
       await p.getByRole('heading',{name:'开通加密信箱'}).waitFor()
       await nav('logs')
       assert.equal(await p.getByText(/小组数据正在后台加载/).count(),1)
       waits.records.release();assert.equal((await recordDone).status(),503)
       await p.getByRole('button',{name:'重试小组数据'}).click()
       await p.getByText(/小组数据正在后台加载|暂时无法读取小组数据/).waitFor({state:'hidden'})
       assert.equal(calls.records,2)
     }else{
       // Records become usable while the mail request is held and then fails.
       waits.records.release();assert.equal((await recordDone).status(),200)
       await p.getByText(/小组数据正在后台加载/).waitFor({state:'hidden'})
       await nav('mail')
       await p.getByRole('heading',{name:'正在读取信箱'}).waitFor()
       waits.mail.release();assert.equal((await mailDone).status(),503)
       await p.getByRole('heading',{name:'暂时读不到信箱'}).waitFor()
       await p.getByRole('button',{name:'重新检查信箱'}).waitFor()
       await nav('bank')
       await p.getByRole('textbox',{name:'搜索题目',exact:true}).waitFor()
     }
   }
   assert.equal(calls.me,0)
   await context.close()
  }
  console.log('Public search works while login is delayed/unavailable; records and mail load and fail independently at desktop/mobile sizes.')
 }finally{if(browser)await browser.close();await new Promise(r=>server.close(r))}
})().catch(e=>{console.error(e);process.exitCode=1})
