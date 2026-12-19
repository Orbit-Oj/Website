const assert=require('node:assert/strict')
const {createServer}=require('node:http')
const {readFileSync}=require('node:fs')
const {resolve,join}=require('node:path')
const {pathToFileURL}=require('node:url')
const {chromium}=require('playwright-core')

async function main(){
  const root=resolve(process.env.ORBIT_ROOT||'.')
  const index=readFileSync(join(root,'index.html'))
  const {empty}=await import(pathToFileURL(join(root,'lib/core.mjs')))
  const server=createServer((req,res)=>{
    if(req.url!=='/'){res.writeHead(404).end();return}
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'})
    res.end(index)
  })
  await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok)})
  const url='http://127.0.0.1:'+server.address().port+'/'
  const fixtureToken='github_pat_EncryptionBrowserFixtureOnly'
  const passphrase='vault regression passphrase 39'
  const wrongPassphrase='wrong regression passphrase 73'
  const mailPassphrase='independent mail regression 82'
  const {makeMailbox}=await import(pathToFileURL(join(root,'lib/mail.mjs')))
  const mailbox=await makeMailbox('123',mailPassphrase)
  const mail=empty('Mail');mail.keys['123']=mailbox.pub
  const key='orbit.credential.v1'
  let browser
  try{
    browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/google-chrome',headless:true})
    const page=await browser.newPage({viewport:{width:1280,height:850}})
    page.setDefaultTimeout(7500)
    const authenticated=[],requests=[],unexpected=[]
    await page.route('https://api.github.com/**',async route=>{
      const req=route.request()
      const path=new URL(req.url()).pathname
      requests.push(path)
      const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'GET, OPTIONS'}
      if(req.method()==='OPTIONS')return route.fulfill({status:200,headers})
      const auth=req.headers().authorization
      if(auth)authenticated.push([path,auth])
      let json
      if(path==='/user')json={id:123}
      else{
        const match=/^\/repos\/Orbit-Oj\/(Users|Database|Submissions|Mail|Releases)(?:\/contents\/(.*))?$/.exec(path)
        if(!match){unexpected.push(path);return route.fulfill({status:404,headers})}
        const [,repo,file]=match
        if(repo==='Releases')json={schema:1,versions:[]}
        else if(!file)json={private:true,full_name:'Orbit-Oj/'+repo,permissions:{push:false}}
        else if(repo==='Users'&&file==='members.json')json={members:[{login:'vaulttester',id:'123',role:'member',links:{}}]}
        else if(repo==='Database'&&file==='index.json')json={items:[]}
        else if(repo==='Mail'&&file==='data/state.json')json=mail
        else if(repo==='Submissions'&&file==='data/state.json')json=empty(repo)
        else {unexpected.push(path);return route.fulfill({status:404,headers})}
      }
      return route.fulfill({headers,json})
    })
    await page.route('https://**/*',route=>{
      if(new URL(route.request().url()).hostname==='api.github.com')return route.fallback()
      unexpected.push(route.request().url());return route.abort()
    })
    const login=()=>page.locator('[data-a="login"]:visible').first().click()
    const submit=()=>page.locator('dialog button[type=submit]').click()
    const loggedIn=()=>page.locator('dialog').waitFor({state:'hidden'})
    const readVault=()=>page.evaluate(k=>localStorage.getItem(k),key)
    const mailPage=()=>page.locator('#side .nav[data-a="nav:mail"]').click()
    const assertMailUnlocked=async()=>{
      await page.locator('[data-a="compose"]:visible').first().waitFor()
      assert.equal(await page.locator('[data-a="unlock"]:visible').count(),0)
    }
    const logout=async()=>{
      await page.locator('#side .nav[data-a="nav:user"]').click()
      await page.locator('[data-a="logout"]:visible').click()
      await page.locator('[data-a="login"]:visible').first().waitFor()
    }
    await page.goto(url)
    assert.equal(await page.evaluate(()=>isSecureContext),true)
    assert.equal(await readVault(),null)
    await login()
    const remembered=page.locator('input[name=remember]')
    assert.equal(await remembered.isChecked(),true,'remember device is now the preselected option')
    await remembered.uncheck()
    await page.locator('input[name=token]').fill(fixtureToken)
    await submit()
    await loggedIn()
    assert.equal(authenticated.filter(([path])=>path==='/user').length,1)
    assert.equal(await readVault(),null,'explicitly unchecked remember-device must not persist a credential')
    await logout()

    await login()
    await page.locator('input[name=token]').fill(fixtureToken)
    assert.equal(await remembered.isChecked(),true)
    await page.locator('input[name=vaultPass]').fill(passphrase)
    await submit()
    await loggedIn()
    const encrypted=await readVault()
    assert.ok(encrypted,'opt-in login must persist encrypted state')
    assert.doesNotMatch(encrypted,/github_pat_|vault regression passphrase/)
    const stored=JSON.parse(encrypted)
    assert.equal(stored.v,1)
    assert.equal(Buffer.from(stored.salt,'base64url').length,16)
    assert.equal(Buffer.from(stored.iv,'base64url').length,12)
    assert.equal(Buffer.from(stored.data,'base64url').length,Buffer.byteLength(fixtureToken)+16)
    await page.evaluate(bundle=>localStorage.setItem('orbit.1.123.mailkey',JSON.stringify(bundle)),mailbox)
    await mailPage()
    await page.locator('[data-a="unlock"]:visible').click()
    assert.equal(await page.locator('input[name=rememberMail]').isChecked(),true,'mail remember is preselected')
    await page.locator('input[name=pass]').fill(mailPassphrase)
    await submit()
    await loggedIn()
    await assertMailUnlocked()

    const afterMail=await readVault()
    assert.ok(afterMail,'mail setup must preserve the remembered GitHub credential')
    const snapshot=await page.evaluate(()=>JSON.stringify({local:{...localStorage},session:{...sessionStorage}}))
    assert.ok(!snapshot.includes(fixtureToken)&&!snapshot.includes(passphrase)&&!snapshot.includes(mailPassphrase))

    const requestsBeforeReload=authenticated.length
    await page.reload()
    await page.locator('[data-a="login"]:visible').first().waitFor()
    assert.equal(await readVault(),afterMail,'reloading must preserve the encrypted vault')
    assert.equal(authenticated.length,requestsBeforeReload,'reload must not submit the stored token')
    await login()
    const requestsBeforeWrongUnlock=requests.length
    await page.locator('input[name=vaultPass]').fill(wrongPassphrase)
    await submit()
    await page.locator('dialog .warn').filter({hasText:/\S/}).waitFor()
    assert.equal(requests.length,requestsBeforeWrongUnlock,'wrong passphrase must not make any GitHub requests')
    assert.equal(await readVault(),afterMail,'wrong passphrase must not delete or replace the vault')

    await page.locator('input[name=vaultPass]').fill(passphrase)
    await submit()
    await loggedIn()
    const newRequests=authenticated.slice(requestsBeforeReload)
    assert.ok(newRequests.some(([path])=>path==='/user'),'unlock must go through the ordinary GitHub sign-in flow')
    assert.ok(authenticated.every(([,value])=>value==='Bearer '+fixtureToken))
    await mailPage()
    await assertMailUnlocked()
    await logout()
    assert.equal(await readVault(),null,'explicit sign-out must remove the remembered device')
    assert.deepEqual(unexpected,[])
    console.log('Encrypted GitHub and mailbox remember-device browser regression passed.')
  }finally{
    await browser?.close()
    await new Promise(ok=>server.close(ok))
  }
}

main().catch(e=>{console.error(e);process.exitCode=1})
