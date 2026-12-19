const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const {createHash}=require('node:crypto')
const {chromium}=require('playwright-core')
const host='https://orbit-auth-preview.test'
const avatarUrl='https://avatars.githubusercontent.com/u/123?s=80'
const avatarPixel=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR00AAAAASUVORK5CYII=','base64')
const legacy='https://orbit-auth-legacy.test'
const member={id:'123',login:'stage-user',role:'owner'}
const paperBytes=Buffer.from('%PDF-1.4 synthetic browser fixture')
const paper={file:'problems/ccf/NOIP2025.pdf',page:1,sha256:createHash('sha256').update(paperBytes).digest('hex'),
  source:'https://noi.ccf.org.cn/zxzy/lnzl/jszl/2025-12-19/123456.shtml'}
const publicProblem={id:'P2000',oj:'lg',title:'Public catalog fixture',level:'入门',tags:[],paper}

;(async()=>{
  assert.ok(process.env.ORBIT_PREVIEW,'Build with node build.mjs --auth-v2-read <output.html> and set ORBIT_PREVIEW')
  const {applyRequest,empty,linksFor}=await import('../lib/core.mjs')
  const preview=readFileSync(process.env.ORBIT_PREVIEW)
  const original=readFileSync('index.html')
  const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/google-chrome',headless:true})
  try{
    for(const width of [1280,360]){
      const page=await browser.newPage({viewport:{width,height:850}})
      page.setDefaultTimeout(7500)
      let signedIn=false,allowWrite=false,avatarFailure=false,avatarRequests=0,state=empty('Submissions'),unblockCatalog,unblockRecords
      const slowCatalog=new Promise(resolve=>{unblockCatalog=resolve}),slowRecords=new Promise(resolve=>{unblockRecords=resolve})
      const writes=[]
      const seen=[],unexpected=[],errors=[]
      page.on('pageerror',error=>errors.push(String(error)))
      await page.route('https://**/*',async route=>{
        const request=route.request(),u=new URL(request.url()),headers=request.headers()
        if(u.href===avatarUrl){
          assert.equal(request.resourceType(),'image')
          assert.equal(headers.referer,undefined)
          assert.equal(headers.authorization,undefined)
          avatarRequests++
          return avatarFailure?route.fulfill({status:404}):route.fulfill({contentType:'image/png',body:avatarPixel})
        }
        if(u.origin===host){
          assert.ok(!headers.authorization,'OAuth requests must not send browser GitHub credentials')
          seen.push([request.method(),u.pathname])
          if(u.pathname==='/')return route.fulfill({contentType:'text/html',body:preview})
          if(u.pathname==='/auth/start'){signedIn=true;return route.fulfill({contentType:'text/html',body:"<script>location.replace('/')</script>"})}
          if(u.pathname==='/auth/logout'&&request.method()==='POST'){signedIn=false;return route.fulfill({status:204})}
          if(u.pathname==='/api/me'&&signedIn)return route.fulfill({json:{login:member.login,role:member.role,submissionsWrite:allowWrite}})
          if(u.pathname.startsWith('/api/oj/')){
            if(!signedIn)return route.fulfill({status:401,json:{error:'unauthenticated'}})
            if(u.pathname.endsWith('/profile'))return route.fulfill({json:{me:{...member,links:linksFor(member,state)},roster:{members:[member]}}})
            if(u.pathname.endsWith('/catalog')){await slowCatalog;return route.fulfill({json:{items:[{id:'P1001',oj:'lg',title:'Preview fixture',level:'入门',tags:[],detail:{body:'Read-only example'},paper}]}})}
            if(u.pathname==='/api/oj/catalog-file/'+paper.file)return route.fulfill({contentType:'application/octet-stream',body:paperBytes})
            if(u.pathname.endsWith('/records')){await slowRecords;return route.fulfill({json:{records:state.records,bindings:state.bindings,topics:{}}})}
            if(u.pathname==='/api/oj/submissions'&&request.method()==='POST'){
              assert.equal(allowWrite,true)
              const req=request.postDataJSON()
              assert.deepEqual(Object.keys(req).sort(),['id','op','p'])
              writes.push(req)
              const result=await applyRequest({scope:'Submissions',roster:{members:[member]},actor:member.id,state,req,now:'2026-12-19T13:00:00Z'})
              state=result.state
              return route.fulfill({json:{summary:result.summary}})
            }
          }
        }
        if(u.origin===legacy){
          assert.ok(!headers.authorization,'Public catalog and paper must not send GitHub credentials')
          if(u.pathname==='/')return route.fulfill({contentType:'text/html',body:original})
          if(u.pathname==='/public-bank/index.json')return route.fulfill({json:{items:[publicProblem]}})
          if(u.pathname==='/public-bank/'+paper.file)return route.fulfill({contentType:'application/pdf',body:paperBytes})
        }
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
      assert.equal(await page.locator('.github-avatar').count(),0)
      assert.equal(avatarRequests,0)
      await click('login')
      const go=page.getByRole('link',{name:'继续使用 GitHub'})
      assert.equal(await go.getAttribute('href'),host+'/auth/start')
      assert.equal(await page.locator('dialog input[name=token],dialog input[name=vaultPass]').count(),0)
      await go.click()
      try{await page.locator('button.avatar[data-a="nav:user"]').waitFor({timeout:5000})}catch(e){console.error({seen,unexpected,errors,url:page.url(),status:await page.evaluate(()=>document.querySelector('#toast')?.textContent).catch(()=>null)});throw e}
      const loading=page.getByText('正在加载完整题库，其他功能可以先用。',{exact:true})
      await loading.waitFor()
      await page.getByRole('heading',{name:'stage-user，欢迎回来',exact:true}).waitFor()
      unblockRecords()
      unblockCatalog()
      await page.locator('header .github-avatar.loaded').waitFor()
      await loading.waitFor({state:'hidden'})
      assert.deepEqual(seen.filter(([,path])=>path.startsWith('/api/oj/')).map(([,path])=>path).sort(),
        ['/api/oj/catalog','/api/oj/profile','/api/oj/profile','/api/oj/records'])
      await nav('bank')
      await page.fill('#q','P1001')
      await click('task:P1001')
      await page.getByText('Read-only example',{exact:true}).waitFor()
      await click('paper')
      await page.getByRole('link',{name:'保存 PDF'}).waitFor()
      await click('openIde')
      assert.equal(await page.locator('[data-a="archive"],[data-a="remote"],[data-a="postTask"]').count(),0)
      assert.equal(await page.locator('[data-a="nav:mail"]').count(),0)
      await nav('forum')
      assert.equal(await page.locator('[data-a="post"]').count(),0)
      assert.equal(await page.locator('[data-a="bind:ybt"]').count(),0)
      allowWrite=true
      await click('refresh')
      await page.getByText('新版 GitHub 登录 · 写入联调。',{exact:false}).waitFor()
      await nav('home')
      await click('bind:ybt')
      await page.locator('dialog input[name=handle]').fill('883999')
      await page.locator('dialog button[type=submit]').click()
      await page.locator('dialog').waitFor({state:'hidden'})
      await page.getByText('待核验 · Uid883999',{exact:true}).waitFor()
      const ticket=writes[0].id
      await click('reviews')
      await click('approve:'+ticket)
      await page.locator('dialog input[name=ownership]').check()
      await page.locator('dialog button[type=submit]').click()
      await page.locator('dialog').waitFor({state:'hidden'})
      await page.locator('#view').getByText('Uid883999',{exact:true}).waitFor()

      await nav('bank')
      await page.fill('#q','P1001')
      await click('task:P1001')
      await click('openIde')
      await page.locator('#code').fill('int main(){return 0;}')
      await click('archive')
      await page.getByText('代码只保存在联调草稿',{exact:false}).waitFor()
      await page.locator('dialog button[type=submit]').click()
      await page.locator('dialog').waitFor({state:'hidden'})
      await nav('logs')
      await page.locator('#recordList').getByText('已归档',{exact:true}).waitFor()
      assert.equal(await page.locator('[data-a^="code:"],[data-a^="edit:"]').count(),0)
      assert.deepEqual(writes.map(r=>r.op),['bind','review','record'])
      assert.deepEqual(writes[1].p,{ticket,accept:true,ownershipConfirmed:true})
      assert.equal(writes[2].p.code,'int main(){return 0;}')
      await nav('user')
      await page.locator('#view .github-avatar.loaded').waitFor()
      assert.equal(await page.locator('#view .github-avatar').getAttribute('referrerpolicy'),'no-referrer')
      assert.equal(await page.locator('#view .github-avatar').evaluate(img=>img.naturalWidth),1)
      if(width===360)await click('drawer')
      await page.locator('#side .github-avatar.loaded').waitFor()
      if(width===360)await click('drawer-close')
      await click('logout')
      await page.locator('[data-a=login]:visible').first().waitFor()
      assert.deepEqual(seen.filter(([method])=>method!=='GET'),[...writes.map(()=>['POST','/api/oj/submissions']),['POST','/auth/logout']])

      assert.equal(await page.locator('.github-avatar').count(),0)
      avatarFailure=true
      await click('login')
      await page.getByRole('link',{name:'继续使用 GitHub'}).click()
      await page.locator('header button.avatar').waitFor()
      await page.waitForFunction(()=>{const img=document.querySelector('header .github-avatar');return img?.complete&&img.naturalWidth===0})
      assert.equal(await page.locator('header .github-avatar').isVisible(),false)
      assert.equal(await page.locator('header button.avatar').textContent(),'S')
      assert.match(await page.locator('header button.avatar').getAttribute('aria-label'),/个人中心/)
      assert.ok(avatarRequests>0)

      await page.goto(legacy)
      assert.equal(await page.getByText('新版 GitHub 登录 · 只读预览。',{exact:false}).count(),0)
      await nav('bank')
      await page.fill('#q','P2000')
      await click('task:P2000')
      await click('paper')
      await page.getByRole('link',{name:'保存 PDF'}).waitFor()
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
