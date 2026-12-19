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
    const readLegacy=()=>page.evaluate(k=>localStorage.getItem(k),key)
    const readDevice=()=>page.evaluate(async()=>{
      const name='orbit-local-device-login'
      if(!(await indexedDB.databases()).some(db=>db.name===name))return null
      const db=await new Promise((ok,fail)=>{
        const req=indexedDB.open(name)
        req.onsuccess=()=>ok(req.result)
        req.onerror=()=>fail(req.error)
      })
      try{
        if(!db.objectStoreNames.contains('vault'))return null
        return await new Promise((ok,fail)=>{
          const req=db.transaction('vault').objectStore('vault').get('active')
          req.onerror=()=>fail(req.error)
          req.onsuccess=()=>{
            const entry=req.result
            if(!entry){ok(null);return}
            const bytes=x=>typeof x==='string'?Uint8Array.from(atob(x),c=>c.charCodeAt(0)):new Uint8Array(x)
            try{
              ok({extractable:entry.key.extractable,algorithm:entry.key.algorithm.name,
                ivLength:bytes(entry.iv).byteLength,cipherLength:bytes(entry.data).byteLength,
                cipherText:new TextDecoder().decode(bytes(entry.data))})
            }catch(e){fail(e)}
          }
        })
      }finally{db.close()}
    })
    const userLoggedIn=()=>page.locator('.avatar[data-a="nav:user"]:visible').waitFor()
    const assertDevice=async()=>{
      const device=await readDevice()
      assert.ok(device,'remember-device must persist an IndexedDB record')
      assert.equal(device.extractable,false)
      assert.equal(device.algorithm,'AES-GCM')
      assert.equal(device.ivLength,12)
      assert.ok(device.cipherLength>=Buffer.byteLength(fixtureToken)+16)
      assert.ok(!device.cipherText.includes(fixtureToken))
      assert.equal(await readLegacy(),null)
    }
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
    assert.equal(await readDevice(),null)
    await login()
    const remembered=page.locator('input[name=remember]')
    assert.equal(await remembered.isChecked(),true,'remember device is preselected')
    assert.equal(await page.locator('input[name=vaultPass]').count(),0,'new sign-in does not ask for a device passphrase')
    await remembered.uncheck()
    await page.locator('input[name=token]').fill(fixtureToken)
    await submit()
    await loggedIn()
    assert.equal(authenticated.filter(([path])=>path==='/user').length,1)
    assert.equal(await readDevice(),null,'explicitly unchecked remember-device must not persist a credential')
    await logout()

    await login()
    await page.locator('input[name=token]').fill(fixtureToken)
    assert.equal(await remembered.isChecked(),true)
    assert.equal(await page.locator('input[name=vaultPass]').count(),0)
    await submit()
    await loggedIn()
    await assertDevice()
    await page.evaluate(bundle=>localStorage.setItem('orbit.1.123.mailkey',JSON.stringify(bundle)),mailbox)
    await mailPage()
    await page.locator('[data-a="unlock"]:visible').click()
    assert.equal(await page.locator('input[name=rememberMail]').isChecked(),true,'mail remember is preselected')
    await page.locator('input[name=pass]').fill(mailPassphrase)
    await submit()
    await loggedIn()
    await assertMailUnlocked()
    await assertDevice()
    const snapshot=await page.evaluate(()=>JSON.stringify({local:{...localStorage},session:{...sessionStorage}}))
    assert.ok(!snapshot.includes(fixtureToken)&&!snapshot.includes(passphrase)&&!snapshot.includes(mailPassphrase))

    const requestsBeforeReload=authenticated.length
    await page.reload()
    await userLoggedIn()
    assert.equal(await page.locator('dialog[open]').count(),0,'restoring GitHub does not show a dialog')
    assert.ok(authenticated.slice(requestsBeforeReload).some(([path])=>path==='/user'),'restoration re-runs ordinary GitHub validation')
    await mailPage()
    await assertMailUnlocked()
    assert.equal(await page.locator('dialog[open]').count(),0)
    await logout()
    assert.equal(await readDevice(),null,'explicit sign-out removes the IndexedDB vault')
    const afterLogout=authenticated.length
    await page.reload()
    await page.locator('[data-a="login"]:visible').first().waitFor()
    assert.equal(await readDevice(),null)
    assert.equal(authenticated.length,afterLogout,'refresh after sign-out cannot authenticate from the removed vault')

    // Migration: reproduce the exact legacy envelope format, independent of production exports.
    const {webcrypto}=require('node:crypto')
    const crypto=webcrypto,encoder=new TextEncoder()
    const legacySalt=crypto.getRandomValues(new Uint8Array(16)),legacyIv=crypto.getRandomValues(new Uint8Array(12))
    const material=await crypto.subtle.importKey('raw',encoder.encode(passphrase),'PBKDF2',false,['deriveKey'])
    const legacyKey=await crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt:legacySalt,iterations:600000},material,{name:'AES-GCM',length:256},false,['encrypt'])
    const legacyCipher=await crypto.subtle.encrypt({name:'AES-GCM',iv:legacyIv,additionalData:encoder.encode('Orbit OJ / device credential / v1'),tagLength:128},legacyKey,encoder.encode(fixtureToken))
    const encoded=x=>Buffer.from(x).toString('base64')
    const legacy=JSON.stringify({v:1,salt:encoded(legacySalt),iv:encoded(legacyIv),data:encoded(legacyCipher)})
    await page.evaluate(({key,legacy})=>localStorage.setItem(key,legacy),{key,legacy})
    await login()
    const requestsBeforeWrongUnlock=requests.length
    await page.locator('input[name=vaultPass]').fill(wrongPassphrase)
    await submit()
    await page.locator('dialog .warn').filter({hasText:/\S/}).waitFor()
    assert.equal(requests.length,requestsBeforeWrongUnlock,'wrong legacy passphrase does not contact GitHub')
    assert.equal(await readLegacy(),legacy)
    assert.equal(await readDevice(),null)
    await page.locator('input[name=vaultPass]').fill(passphrase)
    await submit()
    await loggedIn()
    await assertDevice()
    await page.reload()
    await userLoggedIn()
    assert.equal(await page.locator('input[name=vaultPass]:visible').count(),0)
    assert.ok(authenticated.every(([,value])=>value==='Bearer '+fixtureToken))
    assert.deepEqual(unexpected,[])
    console.log('Automatic GitHub and mailbox restore, logout, and legacy migration browser regression passed.')
  }finally{
    await browser?.close()
    await new Promise(ok=>server.close(ok))
  }
}

main().catch(e=>{console.error(e);process.exitCode=1})
