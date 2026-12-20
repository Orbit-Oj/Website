const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('playwright-core');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
  try {
    const page=await browser.newPage({viewport:{width:1280,height:900}});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    const me={id:'42',login:'fixture-me',role:'member',links:{}};
    const peer={id:'43',login:'fixture-peer',role:'member'};
    const defaults={bio:true,favorites:true,problemStats:true,bindings:true};
    let own={bio:'',visibility:{...defaults},favorites:[],markedDone:[]},peerReads=0;
    const topic={id:'topic-fixture',title:'测试话题',section:'算法交流',by:peer.id,last:'2026-12-20T05:30:00Z',at:'2026-12-20T05:30:00Z',body:'测试讨论',replies:[{by:me.id,body:'测试回复',at:'2026-12-20T05:31:00Z'}]};
    await page.addInitScript(()=>{
      localStorage.setItem('orbit.network-choice.v1','lite');
      localStorage.setItem('orbit.oauth.live.1.42.fav.O1001','true');
    });
    const dist=path.resolve(__dirname,'../dist');
    await page.route('**/*',async r=>{
      const u=new URL(r.request().url()),p=u.pathname;
      const json=body=>r.fulfill({json:body});
      if(u.hostname!=='orbit.test')return r.abort();
      if(p==='/app')return r.fulfill({contentType:'text/html',body:fs.readFileSync(path.join(dist,'preview.html'))});
      if(p==='/api/oj/profile')return json({me,roster:{members:[me,peer]},capabilities:{submissionsWrite:true,discussionWrite:true,managedMail:true,memberProfiles:true}});
      if(p==='/api/oj/records')return json({records:{},topics:{[topic.id]:topic}});
      if(p==='/api/oj/member-profile'){
        if(r.request().method()==='POST'){
          const q=r.request().postDataJSON();
          if(q.op==='bio')own.bio=q.bio;
          if(q.op==='privacy')own.visibility=q.visibility;
          if(q.op==='progress')for(const c of q.changes){
            const set=new Set(own[c.kind]);if(c.enabled)set.add(c.id);else set.delete(c.id);own[c.kind]=[...set];
          }
          return json({memberId:me.id,profile:own});
        }
        if(!u.search||u.searchParams.has('self'))return json({memberId:me.id,profile:own});
        if(u.searchParams.get('id')===me.id)return json({member:me,...(own.visibility.bio?{bio:own.bio}:{}),...(own.visibility.favorites?{favorites:own.favorites}:{})});
        peerReads++;
        return json({member:peer,bio:'<img src=x onerror=alert(1)>',favorites:['O1001'],stats:{completed:4,accepted:3,submissions:5,platforms:[{oj:'cf',accepted:3}]},bindings:[{oj:'cf',handle:'peerCF'}]});
      }
      if(p==='/api/oj/managed-mail')return json({threads:[],recipients:[peer]});
      if(p==='/public-index.bin')return r.fulfill({contentType:'application/octet-stream',body:fs.readFileSync(path.join(dist,'public-index.bin'))});
      if(/^\/statement-renderer-[a-f0-9]+\.js$/.test(p))return r.fulfill({contentType:'application/javascript',body:fs.readFileSync(path.join(dist,p.slice(1)))});
      return r.fulfill({status:404,body:''});
    });
    await page.goto('https://orbit.test/app');
    await page.locator('[data-a="nav:user"]').first().click();
    await page.locator('[data-a="editMemberBio"]').waitFor();
    await page.waitForFunction(()=>!document.body.innerText.includes('正在加载云端个人简介和隐私设置'));
    await page.locator('[data-a="editMemberBio"]').click();
    await page.locator('textarea[name="bio"]').fill('我的新简介');
    await page.getByRole('button',{name:'保存简介'}).click();
    await page.getByText('我的新简介',{exact:true}).waitFor();
    assert.equal(own.bio,'我的新简介');assert.deepEqual(own.favorites,['O1001']);
    await page.locator('[data-a="profile:privacy"]').click();
    await page.locator('input[name="favorites"]').uncheck();
    await page.getByRole('button',{name:'保存隐私设置'}).click();
    await page.getByText('隐私设置已保存',{exact:true}).waitFor();
    assert.equal(own.visibility.favorites,false);
    await page.locator('[data-a="memberProfile:42"]').click();
    await page.getByText('我的新简介',{exact:true}).waitFor();
    assert.equal(await page.getByRole('heading',{name:'收藏题目'}).count(),0);
    await page.locator('[data-a="nav:forum"]').first().click();
    await page.locator('[data-a="topic:topic-fixture"]').first().waitFor();
    assert.equal(await page.locator('[data-a="memberProfile:43"] .avatar').count(),1);
    await page.locator('[data-a="memberProfile:43"]').click();
    await page.getByRole('heading',{name:'题目数据'}).waitFor();
    await page.getByText('<img src=x onerror=alert(1)>',{exact:true}).waitFor();
    assert.equal(await page.locator('.member-bio img').count(),0);
    await page.locator('[data-a="memberBack"]').click();
    await page.locator('[data-a="topic:topic-fixture"]').first().click();
    await page.locator('.post [data-a="memberProfile:43"]').click();
    await page.getByRole('heading',{name:'题目数据'}).waitFor();
    assert.equal(peerReads,2);
    await page.locator('[data-a="memberMessage:43"]').click();
    await page.locator('dialog[open] [name="managedTo"][value="43"]').waitFor({state:'attached'});
    assert.equal(await page.locator('dialog[open] [name="managedTo"]').count(),1);
    await page.getByRole('button',{name:'关闭',exact:true}).click();
    assert.deepEqual(errors,[]);
    console.log('Member profile browser: bio, migration, privacy, XSS, discussion avatar/name, return, fresh reads and preselected mail passed');
  } finally {await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
