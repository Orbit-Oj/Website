const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const {chromium}=require('playwright-core')
;(async()=>{
 const app=readFileSync(process.env.ORBIT_PREVIEW),host='https://orbit-auth-preview.test'
 const {makeMailbox}=await import('../lib/mail.mjs')
 const pass='fixture recovery passphrase 39', owner={id:'42',login:'fixture-owner',role:'owner'},other={id:'44',login:'fixture-other',role:'admin'}
 const first=await makeMailbox(owner.id,pass),second=await makeMailbox(other.id,pass)
 const browser=await chromium.launch({executablePath:process.env.CHROME,headless:true})
 try{
  const c=await browser.newContext({viewport:{width:360,height:820}})
  let me=owner, foreign=0
  await c.route('https://**/*',async r=>{
    const url=new URL(r.request().url()),path=url.pathname
    if(url.href==='https://ybt.ssoier.cn/problem_show.php?pid=1006'){
      assert.equal(r.request().method(),'GET');assert.equal(r.request().postData(),null);foreign++
      return r.fulfill({contentType:'text/html; charset=utf-8',body:'<h1>一本通原站 fixture</h1>'})
    }
    if(url.origin!==host)return r.fulfill({status:404,body:''})
    if(path==='/app')return r.fulfill({contentType:'text/html',body:app})
    if(path==='/api/me')return r.fulfill({json:{login:me.login,role:me.role,submissionsWrite:true,mailPreview:true}})
    if(path==='/api/oj/profile')return r.fulfill({json:{me,roster:{members:[owner,other]}}})
    if(path==='/api/oj/catalog')return r.fulfill({json:{items:[{id:'YBT1006',title:'一本通测试',oj:'ybt',level:'入门',tags:[],url:'https://ybt.ssoier.cn/problem_show.php?pid=1006'}]}})
    if(path==='/api/oj/records')return r.fulfill({json:{records:{}}})
    if(path==='/api/oj/mail'){
      assert.equal(r.request().method(),'GET')
      return r.fulfill({json:{keys:{[owner.id]:first.pub,[other.id]:second.pub},threads:{},done:{}}})
    }
    return r.fulfill({status:404,body:''})
  })
  const p=await c.newPage()
  p.setDefaultTimeout(7500)
  async function nav(k){
    if(!await p.locator('body').evaluate(e=>e.classList.contains('drawer-open')))await p.locator('[data-a="drawer"]:visible').click()
    await p.locator('#side .nav[data-a="nav:'+k+'"]').click()
  }
  const lock=()=>p.getByRole('button',{name:'锁定信箱并忘记本机解锁',exact:true})
  const unlock=()=>p.getByRole('button',{name:'解锁信箱',exact:true})
  await p.goto(host+'/app')
  await nav('mail')
  await unlock().click()
  await p.locator('input[name=pass]').fill(pass)
  await p.locator('input[type=file]').setInputFiles({name:'fixture.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({purpose:'orbit-oj-mail-live-v1',bundle:first}))})
  assert.equal(await p.locator('input[name=rememberMail]').isChecked(),true)
  await p.getByRole('button',{name:'在此设备解锁'}).click()
  await lock().waitFor()
  const cache=await p.evaluate(()=>new Promise((resolve,reject)=>{
    const req=indexedDB.open('orbit-oauth-local-mailbox',1)
    req.onerror=reject;req.onsuccess=()=>{
      const db=req.result,tx=db.transaction('vault'),row=tx.objectStore('vault').get('42')
      tx.oncomplete=()=>{db.close();resolve({key:row.result.key.extractable, envelope:row.result.envelope})}
    }
  }))
  assert.equal(cache.key,false)
  assert.ok(!JSON.stringify(cache).includes(pass))
  await p.reload();await nav('mail');await lock().waitFor()
  me=other;await p.reload();await nav('mail');await unlock().waitFor()
  assert.equal(await lock().count(),0)
  me=owner;await p.reload();await nav('mail');await lock().click();await unlock().waitFor()
  await p.reload();await nav('mail');await unlock().waitFor()
  await nav('bank')
  await p.getByRole('button',{name:/YBT1006 一本通测试/}).click()
  await p.getByRole('button',{name:'打开 IDE',exact:true}).click()
  const ybt=p.getByRole('link',{name:'复制并去一本通提交'})
  assert.equal(await ybt.getAttribute('href'),'https://ybt.ssoier.cn/problem_show.php?pid=1006')
  const [orig]=await Promise.all([p.waitForEvent('popup'),ybt.click()])
  await orig.waitForURL('https://ybt.ssoier.cn/problem_show.php?pid=1006',{timeout:10000}); await orig.getByRole('heading',{name:'一本通原站 fixture'}).waitFor({timeout:3000}).catch(async e=>{console.error({url:orig.url(),body:await orig.locator('body').innerText().catch(()=>''),foreign});throw e})
  assert.equal(foreign,1)
  await c.close()
  console.log('OAuth mail persistence, account isolation, explicit forget, and YBT HTTPS handoff passed')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
