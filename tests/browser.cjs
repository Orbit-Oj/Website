const {chromium}=require('playwright-core')
const {pathToFileURL}=require('node:url')
const {resolve}=require('node:path')
const assert=require('node:assert/strict')
;(async()=>{
  const {applyRequest,empty}=await import('../lib/core.mjs')
  const {makeMailbox}=await import('../lib/mail.mjs')
  const fixtureKey=(await makeMailbox('225','test fixture only')).pub
  const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/google-chrome',headless:true})
  try{
    for(const width of [1280,360]){
      const p=await browser.newPage({viewport:{width,height:width===360?800:900}})
      p.setDefaultTimeout(7500)
      const errors=[],commands=[]
      p.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,200))})
      p.on('pageerror',err=>{errors.push(String(err));console.error(err.stack)})
      let role='member'
      const users=()=>({members:[{login:'tester',id:'123',role,links:{}},{login:'testpeer',id:'225',role:'member',links:{}}]})
      let mailbox=empty('Mail');mailbox.keys['225']=fixtureKey
      let submissions=empty('Submissions')
      const letters={}
      await p.route('https://api.github.com/**',async route=>{
        const url=new URL(route.request().url()),r=url.pathname.split('/'),repo=r[3],file=r.slice(5).join('/')
        const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'GET, POST, OPTIONS'}
        if(route.request().method()==='OPTIONS')return route.fulfill({status:200,headers})
        let json
        if(url.pathname==='/user')json={id:123}
        else if(r[4]==='issues'){
          const msg=route.request().postDataJSON()
          commands.push(JSON.parse(Buffer.from(msg.body.slice(9),'base64').toString()))
          if(repo==='Mail'&&route.request().method()==='POST'){
            const receipt=await applyRequest({scope:repo,roster:users(),actor:'123',state:mailbox,req:commands.at(-1),now:'2026-01-03T08:01:00Z'})
            mailbox=receipt.state;Object.assign(letters,receipt.files)
          }
          if(repo==='Submissions'&&route.request().method()==='POST'){
            const receipt=await applyRequest({scope:repo,roster:users(),actor:'123',state:submissions,req:commands.at(-1),now:new Date().toISOString(),fetchRows:async()=>({rows:[]})})
            submissions=receipt.state;Object.assign(letters,receipt.files)
          }
          json={number:commands.length}
        }
        else if(!file)json={private:true,full_name:'Orbit-Oj/'+repo,permissions:{push:false}}
        else if(repo==='Releases')json={schema:1,versions:[]}
        else if(repo==='Users')json=users()
        else if(repo==='Database')json={items:[{id:'CF4A',oj:'cf',title:'Watermelon',level:'800',url:'https://codeforces.com/problemset/problem/4/A',tags:['数学']}]}
        else if(repo==='Mail')json=file.startsWith('mail/letters/')?JSON.parse(letters[file]):mailbox
        else json=file.startsWith('code/')?letters[file]:submissions
        return route.fulfill({headers,json})
      })
      const submit=async()=>{
        await p.locator('dialog button[type=submit]').click()
        await p.locator('dialog').waitFor({state:'hidden',timeout:8500})
      }
      const click=async a=>{
        if(a.startsWith('nav:')){
          if(width===360&&await p.locator('#side[inert]').count())await p.locator('[data-a=drawer]').click()
          await p.locator('#side .nav[data-a="'+a+'"]').click()
          await p.locator('#side[inert]').waitFor({state:width===360?'attached':'detached'})
          return
        }
        await p.locator('[data-a="'+a+'"]:visible').first().click()
      }
      const within=async()=>assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
      await p.goto(pathToFileURL(resolve('index.html')).href)
      await within()
      assert.equal(await p.locator('.zone').count(),8)
      assert.deepEqual(await p.locator('#side .nav span').allTextContents(),['主页','题库','训练题单','比赛','评测记录','讨论区','站内信','我的收藏','个人中心'])
      await p.screenshot({path:'orbit-'+width+'.png'})
      if(width===360){
        await click('drawer')
        await p.locator('#side .nav.active').waitFor()
        await p.evaluate(()=>Promise.all(document.getAnimations().map(a=>a.finished)))
        await p.screenshot({path:'orbit-drawer.png'})
        await p.keyboard.press('Escape')
      }
      await click('bind:cf');await p.locator('dialog').waitFor()
      assert.equal(await p.locator('dialog input').count(),0)
      await click('close')
      await click('zone:0');assert.equal(await p.locator('.row .name').count(),1)
      await p.goBack()
      await p.locator('.binds').waitFor()
      await p.goForward()
      await p.locator('#q').waitFor()
      assert.equal(await p.locator('.row .name').count(),1)
      await click('clear');assert.equal(await p.locator('.row .name').count(),8)
      await within()
      await p.screenshot({path:'orbit-bank-'+width+'.png'})
      await p.locator('#q').fill('前缀和')
      assert.equal(await p.locator('.row .name').count(),1)
      await click('fav:O1001');await click('task:O1001');await within()
      await p.locator('#code').fill('int main(){return 0;}')
      if(width===360){await click('toCode');await click('toStory')}
      assert.equal(await p.locator('.gutter').textContent(),'1')
      const downloading=p.waitForEvent('download')
      await click('downloadCode')
      assert.equal((await downloading).suggestedFilename(),'O1001.cpp')
      await click('part:1');await p.reload();await click('nav:bank');await click('task:O1001')
      assert.equal(await p.locator('#code').inputValue(),'int main(){return 0;}')
      await click('addList');await p.fill('dialog input[name=title]','每周一练')
      await p.locator('dialog [value="O1002"]').check();await submit()
      assert.equal(await p.locator('.taskline').count(),2)
      await click('moveDown:0')
      assert.equal(await p.locator('.taskline .name').first().innerText(),'最长晴夜')
      await click('raceList');await submit();await within()
      await click('raceMark:O1002');await click('task:O1001')
      assert(await p.locator('.timebar').isVisible());await within()
      await click('taskBack');await click('finishRace');await submit()
      assert.match(await p.locator('#view').innerText(),/已结束/)
      await click('nav:user');await click('profile:prefs');await within()
      await p.screenshot({path:'orbit-profile-'+width+'.png'})
      await p.selectOption('[name=indent]','2')
      await p.selectOption('[name=theme]','dark')
      await p.fill('[name=nickname]','小行星')
      await p.click('#settings [type=submit]')
      await click('nav:home')
      assert.equal(await p.locator('html').getAttribute('data-theme'),'dark')
      if(width===1280)await p.screenshot({path:'orbit-dark.png'})
      await click('find');await p.fill('#searchEvery','O1001')
      await p.keyboard.press('Enter');await p.locator('#code').waitFor()
      assert.equal(await p.locator('#code').evaluate(c=>c.style.tabSize),'2')
      await click('nav:user');await click('profile:prefs');await click('resetPrefs')
      await click('profile:data');await within()
      await p.screenshot({path:'orbit-backup-'+width+'.png'})
      await click('nav:saved');assert.equal(await p.locator('.row .name').count(),1)
      await click('nav:contest');await within()
      await click('nav:forum');await within()
      await click('nav:home')
      for(role of ['member','admin']){
        await click('login');await p.fill('input[name=token]','github_pat_'+'fixture')
        await p.locator('dialog button[type=submit]').click()
        await p.locator('dialog').waitFor({state:'hidden'})
        await click('nav:home')
        if(role==='member'){
          await click('bind:cf')
          await p.fill('dialog [name=handle]','sample_claim');await submit()
          assert.equal(commands.at(-1).op,'bind')
          await click('refresh')
          await p.getByText('待核验 · sample_claim',{exact:true}).waitFor()
          await click('nav:forum');await click('post')
          await p.fill('dialog input[name=title]','前缀和练习')
          await p.fill('dialog textarea','<b>怎样防止溢出？</b>');await submit()
          const post=commands.at(-1);assert.equal(post.op,'topic')
          await click('refresh');await click('topic:'+post.id)
          assert.equal(await p.locator('.post p').first().textContent(),post.p.body)
          await p.fill('#postText','使用足够大的整型');await click('postReply')
          await p.waitForFunction(()=>document.querySelector('#postText')?.value==='')
          await click('refresh');await p.getByText('使用足够大的整型',{exact:true}).waitFor();assert.equal(await p.locator('.post').count(),2)
          await within()
        }else{
          await click('reviews')
          assert.equal(await p.locator('[data-a^="approve:"]').count(),0)
          await click('close');await click('nav:contest');await click('publishRace')
          await p.locator('dialog [value="CF4A"]').check()
          await submit();assert.equal(commands.at(-1).op,'event')
          await click('refresh')
          await p.locator('#view .taskline').first().waitFor()
        }
        await click('nav:bank');await p.fill('#q','CF4A');await click('task:CF4A')
        await p.fill('#code','int main(){}')
        if(role==='member')await p.screenshot({path:'orbit-task-'+width+'.png'})
        await click('archive');await p.locator('dialog button[type=submit]').click()
        await p.locator('dialog').waitFor({state:'hidden'})
        assert.equal(commands.at(-1).op,'record');assert.equal(commands.at(-1).p.code,'int main(){}')
        await click('nav:logs');await within();assert.equal(await p.locator('[data-a=import]').count(),role==='member'?0:1)
        await click('refresh')
        await p.locator('#recordList .item').nth(role==='member'?0:1).waitFor()
        await p.selectOption('#recUser','self')
        await p.selectOption('#recResult','已归档')
        await within()
        assert.equal(await p.locator('#recordList .item').count(),role==='member'?1:2)
        assert.equal(await p.locator('#recordList [data-a^="edit:"]').count(),role==='member'?0:2)
        await p.locator('#recordList [data-a^="code:"]').first().click()
        await p.locator('dialog pre').waitFor()
        assert.match(await p.locator('dialog pre').innerText(),/int main/)
        await click('close')
        await click('nav:mail');await within()
        if(role==='member'){
          await click('unlock');await p.fill('input[name=pass]','local fixture passphrase')
          await p.locator('dialog button[type=submit]').click()
          await p.locator('dialog').waitFor({state:'hidden',timeout:15000})
          await click('refresh')
          await click('compose')
          await p.locator('input[name=who]').check()
          await p.locator('textarea[name=text]').fill('private mail body')
          await p.locator('dialog button[type=submit]').click()
          await p.locator('dialog').waitFor({state:'hidden'})
          assert.equal(commands.at(-1).op,'send')
          assert(!JSON.stringify(commands).includes('private mail body'))
          await click('refresh')
          await p.getByText('private mail body',{exact:true}).waitFor()
          await within()
        }
        await click('nav:user');await within()
        assert(!await p.evaluate(()=>JSON.stringify(localStorage).includes('github_pat_')))
        await click('logout')
      }
      await click('nav:bank')
      assert.equal(await p.locator('.row .name').count(),8)
      assert.deepEqual(errors,[])
      console.log(width,'px OK')
      await p.close()
    }
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1})
