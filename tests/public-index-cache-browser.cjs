const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const {chromium}=require('playwright-core')
;(async()=>{
 const app=readFileSync(process.env.ORBIT_PREVIEW)
 const binary=readFileSync(process.env.ORBIT_PUBLIC_INDEX)
 const host='https://orbit-auth-preview.test',me={id:'42',login:'fixture-member',role:'member'}
 const b=await chromium.launch({executablePath:process.env.CHROME,headless:true})
 try{
  const c=await b.newContext({viewport:{width:1280,height:840}})
  let publicHits=0, profileHits=0, privateHits=0, block=false, release
  const pause=new Promise(r=>release=r)
  await c.route('https://**/*',async r=>{
    const url=new URL(r.request().url()),path=url.pathname
    if(url.origin!==host)return r.fulfill({status:404,body:''})
    if(path==='/app')return r.fulfill({contentType:'text/html; charset=utf-8',body:app})
    if(path==='/public-index.bin'){publicHits++;return r.fulfill({contentType:'application/octet-stream',body:binary})}
    if(path==='/api/oj/profile'){profileHits++;if(block)await pause;return r.fulfill({json:{me,roster:{members:[me]}}})}
    if(path==='/api/me')return r.fulfill({json:{login:me.login,role:me.role,submissionsWrite:true}})
    if(path==='/api/oj/records')return r.fulfill({json:{records:{}}})
    if(path.startsWith('/api/oj/catalog'))privateHits++
    return r.fulfill({status:404,body:''})
  })
  const p=await c.newPage();p.setDefaultTimeout(7500)
  async function search(){
    await p.locator('#side .nav[data-a="nav:bank"]').click()
    await p.getByRole('textbox',{name:'搜索题目',exact:true}).fill('P1001')
    await p.getByRole('button',{name:/P1001 A\+B Problem/}).waitFor()
  }
  await p.goto(host+'/app');await search()
  await p.waitForFunction(()=>!document.querySelector('#total').textContent.startsWith('已载入范围'))
  assert.equal(publicHits,1)
  await p.reload();await search();assert.equal(publicHits,1,'warm refresh must not download index again')
  await p.getByText('fixture-member',{exact:true}).first().waitFor({state:'attached'})
  const refresh=p.locator('.top [data-a="refresh"]')
  const count=profileHits;block=true
  await refresh.click()
  assert.equal(await refresh.isEnabled(),false)
  await refresh.dispatchEvent('click')
  await p.waitForTimeout(100)
  assert.equal(profileHits,count+1)
  release()
  await p.getByText('小组数据已同步',{exact:true}).waitFor()
  assert.equal(privateHits,0);assert.equal(publicHits,1)
  assert.equal(await p.locator('.top [data-a="refresh"]').isEnabled(),true)
  console.log('Warm refresh uses browser cache; double click sends only one workspace refresh')
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
