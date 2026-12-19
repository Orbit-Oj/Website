const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const {chromium}=require('playwright-core')
const host='https://orbit-auth-preview.test'
const legacy='https://orbit-auth-legacy.test'
const member={id:'123',login:'stage-user',role:'owner'}

;(async()=>{
  assert.ok(process.env.ORBIT_PREVIEW,'Build with node build.mjs --auth-v2-read <output.html> and set ORBIT_PREVIEW')
  const preview=readFileSync(process.env.ORBIT_PREVIEW)
  const original=readFileSync('index.html')
  const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/google-chrome',headless:true})
  try{
    for(const width of [1280,360]){
      const page=await browser.newPage({viewport:{width,height:850}})
      page.setDefaultTimeout(7500)
      let signedIn=false
      const seen=[],unexpected=[],errors=[]
      page.on('pageerror',error=>errors.push(String(error)))
      await page.route('https://**/*',async route=>{
        const request=route.request(),u=new URL(request.url()),headers=request.headers()
        if(u.origin===host){
          assert.ok(!headers.authorization,'OAuth requests must not send browser GitHub credentials')
          seen.push([request.method(),u.pathname])
          if(u.pathname==='/')return route.fulfill({contentType:'text/html',body:preview})
          if(u.pathname==='/auth/start'){signedIn=true;return route.fulfill({contentType:'text/html',body:"<script>location.replace('/')</script>"})}
          if(u.pathname==='/auth/logout'&&request.method()==='POST'){signedIn=false;return route.fulfill({status:204})}
          if(u.pathname.startsWith('/api/oj/')){
            if(!signedIn)return route.fulfill({status:401,json:{error:'unauthenticated'}})
            if(u.pathname.endsWith('/profile'))return route.fulfill({json:{me:{...member,links:{}},roster:{members:[member]}}})
            if(u.pathname.endsWith('/catalog'))return route.fulfill({json:{items:[{id:'P1001',oj:'lg',title:'Preview fixture',level:'入门',tags:[],detail:{body:'Read-only example'}}]}})
            if(u.pathname.endsWith('/records'))return route.fulfill({json:{records:{},topics:{}}})
          }
        }
        if(u.origin===legacy&&u.pathname==='/')return route.fulfill({contentType:'text/html',body:original})
        if(u.origin==='https://api.github.com'&&u.pathname==='/repos/Orbit-Oj/Releases/contents/versions.json'){
          assert.ok(!headers.authorization)
          const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*'}
          return request.method()==='OPTIONS'?route.fulfill({status:204,headers:cors}):route.fulfill({headers:cors,json:{schema:1,versions:[]}})
        }
        unexpected.push(request.url())
        return route.abort()
      })
      const click=action=>page.locator('[data-a="'+action+'"]:visible').first().click()
      const nav=async what=>{
        if(width===360)await click('drawer')
        await page.locator('#side .nav[data-a="nav:'+what+'"]').click()
      }
      await page.addInitScript(()=>{if(location.hostname==='orbit-auth-preview.test')localStorage.setItem('orbit.credential.v1','legacy fixture')})
      await page.goto(host)
      await page.getByText('新版 GitHub 登录 · 只读预览。',{exact:false}).waitFor()
      await click('login')
      const go=page.getByRole('link',{name:'继续使用 GitHub'})
      assert.equal(await go.getAttribute('href'),host+'/auth/start')
      assert.equal(await page.locator('dialog input[name=token],dialog input[name=vaultPass]').count(),0)
      await go.click()
      try{await page.locator('button.avatar[data-a="nav:user"]').waitFor({timeout:5000})}catch(e){console.error({seen,unexpected,errors,url:page.url(),status:await page.evaluate(()=>document.querySelector('#toast')?.textContent).catch(()=>null)});throw e}
      assert.deepEqual(seen.filter(([,path])=>path.startsWith('/api/oj/')).map(([,path])=>path).sort(),
        ['/api/oj/catalog','/api/oj/profile','/api/oj/profile','/api/oj/records'])
      await nav('bank')
      await page.fill('#q','P1001')
      await click('task:P1001')
      await page.getByText('Read-only example',{exact:true}).waitFor()
      await click('openIde')
      assert.equal(await page.locator('[data-a="archive"],[data-a="remote"],[data-a="postTask"]').count(),0)
      assert.equal(await page.locator('[data-a="nav:mail"]').count(),0)
      await nav('forum')
      assert.equal(await page.locator('[data-a="post"]').count(),0)
      await nav('user')
      await click('logout')
      await page.locator('[data-a=login]:visible').first().waitFor()
      assert.deepEqual(seen.filter(([method])=>method!=='GET'),[['POST','/auth/logout']])

      await page.goto(legacy)
      assert.equal(await page.getByText('新版 GitHub 登录 · 只读预览。',{exact:false}).count(),0)
      await click('login')
      await page.locator('dialog input[name=token]').waitFor()
      assert.equal(await page.getByRole('link',{name:'继续使用 GitHub'}).count(),0)
      assert.deepEqual(unexpected,[])
      assert.deepEqual(errors,[])
      await page.close()
      console.log(width+' px: OAuth read preview and default legacy login passed.')
    }
  }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1})
