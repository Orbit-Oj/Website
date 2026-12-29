const {chromium}=require('playwright-core')
const {gzipSync}=require('node:zlib')
const {createHash}=require('node:crypto')
const {readFileSync}=require('node:fs')
const {pathToFileURL}=require('node:url')
const {resolve}=require('node:path')
const assert=require('node:assert/strict')
;(async()=>{
  const {applyRequest,empty}=await import('../lib/core.mjs')
  const {makeMailbox}=await import('../lib/mail.mjs')
  const fixtureKey=(await makeMailbox('225','test fixture only')).pub
  const indexDir=process.env.ORBIT_BANK
  const testPaper=Buffer.from('%PDF-1.4\n%fixture')
  const sha=body=>createHash('sha256').update(body).digest('hex')
  const bodyPack=gzipSync(JSON.stringify({P10086:{detail:{body:'small example',samples:[['in','out']]}}}))
  const tmp=gzipSync(JSON.stringify([
    {id:'P10086',oj:'lg',title:'口算比赛',level:'普及',tags:['数学'],packet:{file:'catalog/text/lg-ff.json.gz',sha256:sha(bodyPack),detail:true,solution:false}},
    {id:'P14638',oj:'lg',title:'序列询问',level:'NOI/NOI+/CTS',tags:['分治','2025','NOIP 提高组'],paper:{file:'problems/ccf/NOIP2025.pdf',page:12,sha256:sha(testPaper),source:'https://noi.ccf.org.cn/zxzy/lnzl/jszl/2025-12-15/854083.shtml'}},
    {id:'abc350_f',oj:'at',title:'Transpose',level:'F',tags:[]},
    {id:'abc001_1',oj:'at',title:'雪',level:'A',aliases:['abc001_A'],tags:[]}
  ]))
  const browseFixtures=[
    ...Array.from({length:196},(_,i)=>({id:'P'+(1196-i),oj:'lg',title:'题库分页测试 '+i,level:i<10?'普及-':'入门',tags:[]})),
    {id:'B2001',oj:'lg',title:'一本书',level:'入门',tags:[]}
  ]
  const fixture={version:2,count:5+browseFixtures.length,items:[{id:'CF4A',oj:'cf',title:'Watermelon',level:'800',url:'https://codeforces.com/problemset/problem/4/A',tags:['数学']},...browseFixtures],
    parts:[{file:'catalog/lg-1.json.gz',count:4,sha256:sha(tmp)}]}
  const manifest=indexDir?JSON.parse(readFileSync(resolve(indexDir,'index.json'))):fixture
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
          const command=JSON.parse(Buffer.from(msg.body.slice(9),'base64').toString())
          if(command.op==='bind'&&command.p.handle==='fixture_fail_binding')return route.fulfill({status:422,headers,json:{message:'fixture rejection'}})
          commands.push(command)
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
        else if(repo==='Database'){
          if(file==='index.json')json=manifest
          else{
            assert.match(file,/^(catalog\/(cf|lg|at)-\d+\.json\.gz|catalog\/text\/(lg|cf|at)-[0-9a-f]{2}\.json\.gz|problems\/ccf\/NOIP2025\.pdf)$/)
            const body=indexDir?readFileSync(resolve(indexDir,file)):file.endsWith('.pdf')?testPaper:file.includes('text/')?bodyPack:tmp
            return route.fulfill({headers,body,contentType:'application/octet-stream'})
          }
        }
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
      await click('bind:ybt');await p.locator('dialog').waitFor()
      assert.equal(await p.locator('dialog input').count(),0)
      await p.getByText('绑定 信息学奥赛一本通',{exact:true}).waitFor()
      await click('close')
      await click('zone:0');assert.equal(await p.locator('.row .name').count(),1)
      await p.goBack()
      await p.locator('.binds').waitFor()
      await p.goForward()
      await p.locator('#q').waitFor()
      assert.equal(await p.locator('.row .name').count(),1)
      await click('clear');assert.equal(await p.locator('.row .name').count(),8)
      const first=p.locator('.problem-table .row').nth(1)
      assert.equal(await first.locator('[data-kind=difficulty]').textContent(),'入门')
      assert.equal(await first.locator('[data-kind=difficulty]').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(254, 76, 97)')
      await first.locator('[data-kind=origin]').waitFor()
      assert(await first.locator('[data-kind=algorithm]').count())
      await click('hide')
      assert.equal(await p.locator('.problem-table [data-kind=algorithm]').count(),0)
      await first.locator('[data-kind=origin]').waitFor()
      await click('hide')
      await first.locator('[data-kind=algorithm]').first().waitFor()
      await within()
      await p.screenshot({path:'orbit-bank-'+width+'.png'})
      await p.locator('#q').fill('前缀和')
      assert.equal(await p.locator('.row .name').count(),1)
      await click('fav:O1001');await click('task:O1001');await within()
      await click('openIde');await p.locator('#code').fill('int main(){return 0;}')
      const siteTheme=await p.locator('html').getAttribute('data-theme')
      assert.equal(await p.locator('.editor').getAttribute('data-editor-theme'),'dark')
      const darkEditor=await p.locator('.editor').evaluate(el=>getComputedStyle(el).backgroundColor)
      await click('editorTheme')
      assert.equal(await p.locator('[data-a=editorTheme]').getAttribute('aria-pressed'),'true')
      assert.equal(await p.locator('.editor').getAttribute('data-editor-theme'),'light')
      assert.notEqual(await p.locator('.editor').evaluate(el=>getComputedStyle(el).backgroundColor),darkEditor)
      assert.equal(await p.locator('html').getAttribute('data-theme'),siteTheme)
      assert.equal(await p.locator('#code').inputValue(),'int main(){return 0;}')
      if(width===360){await click('toStory');await click('openIde')}
      assert.equal(await p.locator('.gutter').textContent(),'1')
      const downloading=p.waitForEvent('download')
      await click('downloadCode')
      assert.equal((await downloading).suggestedFilename(),'O1001.cpp')
      await click('part:1');await p.reload();await click('nav:bank');await click('task:O1001')
      await click('openIde');assert.equal(await p.locator('#code').inputValue(),'int main(){return 0;}')
      assert.equal(await p.locator('.editor').getAttribute('data-editor-theme'),'light')
      assert.equal(await p.locator('html').getAttribute('data-theme'),siteTheme)
      await click('editorTheme');assert.equal(await p.locator('.editor').getAttribute('data-editor-theme'),'dark')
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
      await p.keyboard.press('Enter');await click('openIde');await p.locator('#code').waitFor()
      assert.equal(await p.locator('#code').evaluate(c=>c.style.tabSize),'2')
      await click('nav:user');await click('profile:prefs');await click('resetPrefs')
      await click('profile:data');await within()
      await p.screenshot({path:'orbit-backup-'+width+'.png'})
      await click('nav:saved');assert.equal(await p.locator('.row .name').count(),1)
      await click('nav:contest');await within()
      await click('nav:forum');await within()
      await click('nav:home')
      await click('login');await click('register');await within()
      const registeredUrl=new URL(await p.getByRole('link',{name:'使用 GitHub 注册'}).getAttribute('href'))
      assert.equal(registeredUrl.origin,'https://github.com');assert.equal(registeredUrl.pathname,'/Orbit-Oj/Website/issues/new');assert.equal(registeredUrl.searchParams.get('body'),'orbit.registration.v1')
      assert.equal(await p.locator('dialog input').count(),0)
      await click('close')
      for(role of ['member','admin']){
        if(role==='admin')submissions.bindings={...submissions.bindings,
          '225:ybt':{id:'deaddead-aaaa-4aaa-aaaa-aaaaaaaaaaaa',by:'225',oj:'ybt',handle:'Uid883263',status:'pending'},
          '225:cf':{id:'deaddead-bbbb-4aaa-aaaa-aaaaaaaaaaaa',by:'225',oj:'cf',handle:'mock_cf_user',status:'pending'}}
        await click('login');await p.locator('input[name=remember]').uncheck();await p.fill('input[name=token]','github_pat_'+'fixture')
        await p.locator('dialog button[type=submit]').click()
        await p.locator('dialog').waitFor({state:'hidden'})
        await click('nav:home')
        if(role==='member'){
          await click('bind:cf')
          await p.fill('dialog [name=handle]','sample_claim');await submit()
          assert.equal(commands.at(-1).op,'bind')
          assert.equal(await p.locator('#toast').textContent(),'绑定申请执行中…')
          assert.doesNotMatch(await p.locator('#toast').textContent(),/#\d|排队/)
          await click('refresh')
          await p.getByText('待核验 · sample_claim',{exact:true}).waitFor()
          assert.equal(await p.locator('#toast').textContent(),'绑定已申请，等待核验')
          await click('bind:at')
          await p.fill('dialog [name=handle]','fixture_fail_binding')
          await p.locator('dialog button[type=submit]').click()
          await p.locator('dialog .warn').filter({hasText:'绑定申请操作执行失败，可以通过以下渠道反馈：讨论区 → 站务反馈'}).waitFor()
          await p.locator('dialog [data-a=requestFeedback]').click()
          await p.locator('#view [data-a="section:站务反馈"].tint').waitFor()
          await click('post')
          assert.equal(await p.locator('dialog [name=section]').inputValue(),'站务反馈')
          await click('close');await click('nav:home')
          await click('bind:ybt');await p.fill('dialog [name=handle]','883262');await submit()
          assert.equal(commands.at(-1).op,'bind')
          assert.deepEqual(commands.at(-1).p,{oj:'ybt',handle:'Uid883262'})
          await click('refresh');await p.getByText('待核验 · Uid883262',{exact:true}).waitFor()
          await click('bind:ybt')
          assert.equal(await p.getByRole('link',{name:'查看原站资料'}).getAttribute('href'),'https://ybt.ssoier.cn/userinfo.php?name=Uid883262')
          const ybtRecordsHref=new URL(await p.getByRole('link',{name:'原站提交记录'}).getAttribute('href'))
          assert.equal(ybtRecordsHref.href.split('?')[0],'https://ybt.ssoier.cn/status.php')
          assert.equal(ybtRecordsHref.hash,'')
          assert.deepEqual([...ybtRecordsHref.searchParams].sort(),[['showlang',''],['showname','Uid883262'],['showpid',''],['showres',''],['start','0']])
          assert.equal(await p.locator('dialog [data-a="sync:ybt"]').count(),0)
          await click('close')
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
          assert.equal(await p.locator('[data-a^="approve:"]').count(),2)
          const cfReview='deaddead-bbbb-4aaa-aaaa-aaaaaaaaaaaa'
          const cfApprove=p.locator('[data-a="approve:'+cfReview+'"]')
          // Two activations before the first Issue response must not enqueue two reviews.
          await cfApprove.evaluate(button=>{button.click();button.click()})
          await p.locator('dialog').waitFor({state:'hidden'})
          const reviewsForCf=()=>commands.filter(command=>command.op==='review'&&command.p.ticket===cfReview)
          assert.equal(reviewsForCf().length,1)
          await click('reviews')
          await cfApprove.click()
          await p.getByText('这条审核已提交，请等待处理',{exact:true}).waitFor()
          assert.equal(reviewsForCf().length,1)
          await click('approve:deaddead-aaaa-4aaa-aaaa-aaaaaaaaaaaa')
          assert(await p.locator('dialog input[name=ownership]').getAttribute('required')!==null)
          await p.locator('dialog input[name=ownership]').check();await submit()
          assert.equal(commands.at(-1).op,'review')
          assert.equal(commands.at(-1).p.ownershipConfirmed,true)
          await click('nav:logs');await click('import')
          await p.selectOption('dialog select[name=oj]','ybt')
          await p.fill('dialog [name=handle]','Uid883263')
          await p.click('dialog button[type=submit]')
          await p.getByRole('alert').filter({hasText:'请添加一本通历史记录 JSON'}).waitFor()
          await p.locator('dialog input[name=file]').setInputFiles({name:'ybt.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify([
            {rid:'900000001',task:'1006',result:'AC',language:'G++14',time:'2026-12-18T19:50:11+08:00',score:100}
          ]))})
          await submit();assert.equal(commands.at(-1).op,'import');assert.equal(commands.at(-1).p.oj,'ybt')
          await click('refresh');await p.getByText('YBT1006',{exact:true}).waitFor()
          assert.equal(await p.getByRole('link',{name:'原题',exact:true}).getAttribute('href'),'https://ybt.ssoier.cn/problem_show.php?pid=1006')
          await click('nav:contest');await click('publishRace')
          await p.locator('dialog [value="CF4A"]').check()
          await submit();assert.equal(commands.at(-1).op,'event')
          await click('refresh')
          await p.locator('#view .taskline').first().waitFor()
        }
        await click('nav:bank')
        await within()
        assert.equal(await p.locator('#total').textContent(),(manifest.count+8)+' 道')
        if(!indexDir&&role==='member'){
          await p.locator('#bank-difficulty summary').click()
          assert.deepEqual(await p.locator('.bank-diff-group h2').allTextContents(),['洛谷','Codeforces','AtCoder','Orbit'])
          assert.equal(await p.locator('[data-bank-diff="lg:入门"] span').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(254, 76, 97)')
          assert.equal(await p.locator('[data-bank-diff="lg:普及-"] span').evaluate(el=>getComputedStyle(el).color),'rgb(255, 255, 255)')
          await within()
          await p.screenshot({path:'orbit-bank-difficulty-'+width+'.png'})
          await p.locator('[data-bank-diff="lg:入门"]').click()
          const ids=p.locator('.problem-table button.name')
          assert.deepEqual((await ids.evaluateAll(a=>a.map(x=>x.dataset.a))).slice(0,3),['task:P1001','task:P1002','task:P1003'])
          assert.equal(await p.locator('.problem-table [data-kind=origin]').evaluateAll(a=>new Set(a.map(x=>x.textContent)).size),1)
          await p.getByRole('button',{name:'第 5 页',exact:true}).click()
          assert.equal(await p.locator('.problem-pagination [aria-current=page]').getAttribute('aria-label'),'第 5 页')
          assert.equal(await ids.first().getAttribute('data-a'),'task:P1101')
          await p.getByRole('spinbutton',{name:'跳转页码'}).fill('8')
          await p.getByRole('button',{name:'跳转',exact:true}).click()
          assert.equal(await p.locator('.problem-pagination [aria-current=page]').getAttribute('aria-label'),'第 8 页')
          assert.equal(await ids.first().getAttribute('data-a'),'task:P1176')
          assert.equal(await p.getByRole('button',{name:'下一页'}).isDisabled(),true)
          await p.selectOption('#oj','at')
          await p.locator('#bank-difficulty summary').click()
          assert.deepEqual(await p.locator('.bank-diff-group h2').allTextContents(),['AtCoder'])
          await p.keyboard.press('Escape')
          assert.equal(await p.locator('#bank-difficulty').getAttribute('open'),null)
          await click('clear')
        }
        for(const [q,id] of [['LG-P10086','P10086'],['ABC350F','abc350_f'],['AT_abc001_1','abc001_1'],['ABC001A','abc001_1'],['cf 4 a','CF4A'],['https://codeforces.com/problemset/problem/4/A','CF4A']]){
          await p.fill('#q',q)
          assert.equal(await p.locator('.row .name').count(),1)
          assert.equal(await p.locator('.row .name').getAttribute('data-a'),'task:'+id)
        }
        await p.fill('#q','P10086');await click('task:P10086')
        if(!indexDir||process.env.CHECK_TEXT){
          await p.locator('#body pre').first().waitFor()
          assert.equal(await p.locator('#body pre').count(),indexDir?4:2)
        }else await p.getByText('当前仅收录题目索引').waitFor()
        await click('taskBack')
        await p.fill('#q','P14638')
        if(!indexDir){
          assert.equal(await p.locator('.problem-table [data-kind=contest]').textContent(),'NOIP 提高组')
          assert.equal(await p.locator('.problem-table [data-kind=year]').textContent(),'2025')
          const difficulty=p.locator('.problem-table [data-kind=difficulty]')
          assert.equal(await difficulty.textContent(),'NOI/NOI+/CTS')
          assert.equal(await difficulty.evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(14, 29, 105)')
          await within()
          await p.screenshot({path:'orbit-bank-contest-'+width+'.png'})
          await click('hide')
          assert.equal(await p.locator('.problem-table [data-kind=algorithm]').count(),0)
          assert.equal(await p.locator('.problem-table [data-kind=contest]').textContent(),'NOIP 提高组')
          assert.equal(await p.locator('.problem-table [data-kind=year]').textContent(),'2025')
          await click('hide')
        }
        await click('task:P14638')
        await click('paper')
        await p.locator('#paperActions a[download]').waitFor()
        assert.match(await p.locator('#paperActions a').first().getAttribute('href'),/#page=12$/)
        await click('taskBack')
        await p.fill('#q','CF4A');await click('task:CF4A')
        await click('openIde');await p.fill('#code','int main(){}')
        if(role==='member')await p.screenshot({path:'orbit-task-'+width+'.png'})
        await click('archive');await p.locator('dialog button[type=submit]').click()
        await p.locator('dialog').waitFor({state:'hidden'})
        assert.equal(commands.at(-1).op,'record');assert.equal(commands.at(-1).p.code,'int main(){}')
        await click('nav:logs');await within();assert.equal(await p.locator('[data-a=import]').count(),role==='member'?0:1)
        await click('refresh')
        await p.locator('#recordList .item').filter({hasText:'已归档'}).nth(role==='member'?0:1).waitFor()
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
        assert.equal(await p.locator('[data-a="profile:members"]').count(),0)
        assert(!await p.evaluate(()=>JSON.stringify(localStorage).includes('github_pat_')))
        await click('logout')
      }
      role='owner'
      await click('login');await p.locator('input[name=remember]').uncheck();await p.fill('input[name=token]','github_pat_fixture');await submit()
      await click('nav:user');await click('profile:members');await within()
      await click('roleRequest:225')
      const roleUrl=new URL(await p.getByRole('link',{name:'提交角色变更'}).getAttribute('href'))
      assert.equal(roleUrl.searchParams.get('body'),'orbit.role.v1:225:admin')
      await click('close');await click('logout')
      await click('nav:bank')
      assert.equal(await p.locator('.row .name').count(),8)
      const testPack=gzipSync(JSON.stringify({pid:'P10086',title:'口算练习',tags:['数学'],difficulty:3,description:'<b>plain</b>',samples:[['a','A'],['b','B']]}))
      const pack=process.env.ORBIT_PACK||{name:'test.ndjson.gz',mimeType:'application/gzip',buffer:testPack}
      await click('pack')
      await p.setInputFiles('dialog input[type=file]',pack)
      await p.click('dialog button[type=submit]')
      try{await p.locator('dialog').waitFor({state:'hidden',timeout:process.env.ORBIT_PACK?100000:8500})}
      catch(e){console.log((await p.locator('dialog').innerText()).slice(-160));throw e}
      await p.fill('#q','洛谷P10086')
      await click('task:P10086')
      await p.locator('#body pre').first().waitFor()
      assert.equal(await p.locator('#body pre').count(),4)
      if(!process.env.ORBIT_PACK)assert.match(await p.locator('#body').innerText(),/<b>plain<\/b>/)
      await within()
      if(indexDir)await p.screenshot({path:'orbit-pack-'+width+'.png'})
      await p.reload();await click('nav:bank')
      await p.waitForFunction(()=>parseInt(document.querySelector('#total').textContent)>8)
      await p.fill('#q','P10086')
      await click('task:P10086')
      await p.locator('#body pre').first().waitFor()
      assert.equal(await p.locator('#body pre').count(),4)
      if(!process.env.ORBIT_PACK){
        await click('nav:bank');await click('pack')
        const broken=Buffer.from(JSON.stringify({pid:'P10086',title:'bad',tags:[],difficulty:1,description:'bad data'})+'\n{')
        await p.setInputFiles('dialog input[type=file]',{name:'broken.jsonl',mimeType:'text/plain',buffer:broken})
        await p.click('dialog button[type=submit]')
        await p.locator('dialog .warn').waitFor()
        await click('close')
        await p.fill('#q','P10086');await click('task:P10086')
        await p.locator('#body pre').first().waitFor()
        assert.equal(await p.locator('#body pre').count(),4)
      }
      assert.deepEqual(errors,[])
      console.log(width,'px OK')
      await p.close()
    }
    // A real HTTP-origin guest automatically receives the entire metadata
    // snapshot without sending an Authorization header or reading private APIs.
    const guest=await browser.newPage({viewport:{width:360,height:800}})
    const unauthorized=[]
    await guest.route('https://api.github.com/**',r=>{
      if(r.request().headers().authorization||!r.request().url().includes('/Releases/'))unauthorized.push(r.request().url())
      return r.fulfill({status:404})
    })
    await guest.route('https://orbit-public.test/**',r=>{
      const file=new URL(r.request().url()).pathname.slice(1)||'index.html'
      if(!/^(index\.html|public-bank\/index\.json|public-bank\/catalog\/(at|cf|lg|ybt|acw)-\d+\.json\.gz)$/.test(file))return r.fulfill({status:404})
      return r.fulfill({body:readFileSync(resolve(file)),contentType:file.endsWith('.html')?'text/html':file.endsWith('.json')?'application/json':'application/octet-stream'})
    })
    await guest.goto('https://orbit-public.test/')
    await guest.locator('[data-a=allbank]').click()
    await guest.waitForFunction(()=>parseInt(document.querySelector('#total').textContent)>41000,{},{timeout:20000})
    await guest.fill('#q','CF4A');await guest.locator('[data-a="task:CF4A"]').click()
    await guest.getByRole('link',{name:'打开原题'}).first().waitFor()
    assert.deepEqual(unauthorized,[])
    console.log('Guest public problem catalog OK')
    await guest.close()
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1})
