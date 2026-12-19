const assert=require('node:assert/strict')
const {createServer}=require('node:http')
const {readFileSync}=require('node:fs')
const {chromium}=require('playwright-core')
;(async()=>{
 const {empty,applyRequest}=await import('../lib/core.mjs')
 const {prepareDeviceCredential}=await import('../lib/credentials.mjs')
 const {makeMailbox,rememberMailboxOnDevice}=await import('../lib/mail.mjs')
 const site=createServer((req,res)=>{res.setHeader('content-type','text/html');res.end(readFileSync('index.html'))})
 await new Promise(resolve=>site.listen(0,'127.0.0.1',resolve))
 const url='http://127.0.0.1:'+site.address().port
 let browser
 try{
  browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',headless:true,args:['--no-sandbox']})
  const dev=await browser.newContext({viewport:{width:360,height:800},serviceWorkers:'block'})
  const p=await dev.newPage()
  const users={members:[{login:'tester',id:'123',role:'member',links:{}}]}
  const cred='github_pat_fixture_device_login',password='fixture password, not a real account'
  let mailbox=empty('Mail'),fail=false,hold=null
  await dev.route('https://api.github.com/**',async route=>{
   const req=route.request(),u=new URL(req.url()),[, , ,repo,kind]=u.pathname.split('/')
   const cors={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,OPTIONS'}
   if(req.method()==='OPTIONS')return route.fulfill({status:200,headers:cors})
   if(u.pathname==='/user'&&hold)await hold
   if(u.pathname==='/user'&&fail)return route.fulfill({status:503,headers:cors,json:{}})
   let json
   if(u.pathname==='/user')json={id:123}
   else if(!kind)json={private:true,full_name:'Orbit-Oj/'+repo,permissions:{push:false}}
   else if(kind==='issues'&&repo==='Mail'){
    const reqValue=JSON.parse(Buffer.from(req.postDataJSON().body.slice(9),'base64').toString())
    const receipt=await applyRequest({scope:'Mail',roster:users,actor:'123',state:mailbox,req:reqValue,now:new Date().toISOString()})
    mailbox=receipt.state;json={number:1}
   }else if(repo==='Users')json=users
   else if(repo==='Mail')json=mailbox
   else if(repo==='Database')json={items:[]}
   else if(repo==='Releases')json={schema:1,versions:[]}
   else json=empty('Submissions')
   await route.fulfill({headers:cors,json})
  })
  const click=a=>p.locator('[data-a="'+a+'"]:visible').first().click()
  const nav=async a=>{if(await p.locator('#side[inert]').count())await click('drawer');await p.locator('#side [data-a="nav:'+a+'"]').first().click()}
  const submit=async()=>{await p.locator('dialog button[type=submit]').click();await p.locator('dialog').waitFor({state:'hidden',timeout:12000})}
  const login=async()=>{await click('login');await p.fill('dialog input[name=token]',cred);assert(await p.locator('dialog input[name=remember]').isChecked());await submit()}
  const signed=()=>p.locator('#side .userbox b').filter({hasText:'tester'}).waitFor({state:'attached',timeout:12000})
  const unlocked=()=>p.getByText('还没有会话',{exact:true}).waitFor({timeout:12000})
  const mailEnvelope=()=>p.evaluate(()=>localStorage.getItem('orbit.device.mail.v1'))
  await p.goto(url);await login();await signed();await nav('mail');await click('unlock')
  await p.fill('dialog input[name=pass]',password);assert(await p.locator('dialog input[name=rememberMail]').isChecked());await submit()
  const encrypted=await mailEnvelope();assert(encrypted&&!encrypted.includes(password))
  await p.reload();await signed();await nav('mail');await unlocked()
  await click('refresh');await unlocked()
  assert.equal(await mailEnvelope(),encrypted)
  await p.evaluate(()=>{window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}));window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))})
  await signed();await nav('mail');await unlocked()
  assert.equal(await mailEnvelope(),encrypted)
  await p.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})))
  await p.evaluate(()=>window.dispatchEvent(new Event('online')));await signed()
  let release;hold=new Promise(resolve=>release=resolve)
  await p.reload()
  await p.getByText('正在恢复登录…',{exact:true}).waitFor()
  await click('login');assert.equal(await p.locator('dialog input[name=token]').count(),0)
  release();hold=null;await signed()
  fail=true;await p.reload();await p.getByText('暂时无法自动登录，可稍后重试或手动登录',{exact:true}).waitFor()
  fail=false;await login();assert.equal(await mailEnvelope(),encrypted)
  await nav('mail');await unlocked()
  await p.reload();await signed();await nav('mail');await unlocked()
  await nav('user')
  await click('logout');await p.locator('#side .userbox b').filter({hasText:'本地访客'}).waitFor({state:'attached'});assert.equal(await mailEnvelope(),null)
  await p.reload();await p.locator('[data-a="login"]').first().waitFor({state:'attached'})
  assert.equal(await p.locator('[data-a="logout"]').count(),0)
  // Legacy vault migration must preserve its existing wrapping key, with no new passphrase.
  const legacyPass='legacy fixture device passphrase',legacy=await prepareDeviceCredential(cred,legacyPass)
  const bundle=await makeMailbox('123',password)
  const legacyMail=await rememberMailboxOnDevice(bundle,'123',password,bundle.pub,legacy.key)
  mailbox.keys['123']=bundle.pub
  await p.evaluate(({token,mail})=>{localStorage.setItem('orbit.credential.v1',token);localStorage.setItem('orbit.device.mail.v1',mail)},{token:legacy.envelope,mail:legacyMail.envelope})
  await click('login');await p.fill('dialog [name=vaultPass]',legacyPass);await submit()
  assert.equal(await p.evaluate(()=>localStorage.getItem('orbit.credential.v1')),null)
  assert.equal(await mailEnvelope(),legacyMail.envelope)
  await p.reload();await signed();await nav('mail');await unlocked()
  await dev.close()
  console.log('Device refresh, page-transition restore, online retry, slow restore, same-token reconnect, logout deletion and legacy migration passed')
 }finally{try{await browser?.close()}finally{site.close()}}
})().catch(err=>{console.error(err);process.exitCode=1})
