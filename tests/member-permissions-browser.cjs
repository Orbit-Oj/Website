const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const {chromium}=require('playwright-core')
;(async()=>{
 const app=readFileSync(process.env.ORBIT_PREVIEW),host='https://orbit-auth-preview.test'
 const owner={id:'42',login:'fixture-owner',role:'owner'}, admin={id:'44',login:'fixture-admin',role:'admin'}, user={id:'43',login:'fixture-member',role:'member'}
 const defaults={basicAccess:true,questionBank:true,managedMail:true,discussionPost:true,postTickets:true}
 const restricted={...defaults,questionBank:false,managedMail:false,discussionPost:false} // old server flag must not restrict the bank
 const problem={id:'P6754',oj:'lg',title:'Private catalog fixture',level:'入门',tags:[],url:'https://www.luogu.com.cn/problem/P6754',detail:{body:'Authorized fixture statement text.'}}
 const browser=await chromium.launch({executablePath:process.env.CHROME,headless:true,args:['--no-sandbox']})
 try{
  for(const [width,me] of [[360,owner],[1280,owner],[360,admin],[1280,user]]){
   const context=await browser.newContext({viewport:{width,height:820},serviceWorkers:'block'})
   let seen=0,catalog=0,topics=0,snapshot={...user,editable:true,revision:0,specialAdmin:false,permissions:defaults}
   const writes=[]
   await context.route('https://**/*',async r=>{
    const url=new URL(r.request().url()),path=url.pathname
    if(url.origin!==host)return r.fulfill({status:404,body:''})
    if(path==='/app')return r.fulfill({contentType:'text/html; charset=utf-8',body:app})
    if(path==='/api/oj/profile')return r.fulfill({json:{me,roster:{members:[owner,admin,user]},capabilities:{
      memberPermissionsAdmin:true,submissionsWrite:true,discussionWrite:true,managedMail:me.role!=='member',permissions:me.role==='member'?restricted:defaults
    }}})
    if(path==='/api/oj/records')return r.fulfill({json:{records:{}}})
    if(path==='/api/oj/catalog'){catalog++;return r.fulfill({json:{items:me.role==='member'?[problem]:[]}})}
    if(path==='/api/oj/submissions'){
     assert.equal(me.role,'owner');topics++
     const payload=r.request().postDataJSON()
     assert.equal(payload.op,'topic')
     assert.equal(payload.p.title,'Synthetic permitted discussion')
     return r.fulfill({json:{summary:'话题已发布'}})
    }
    if(path==='/api/oj/member-permissions'){
     seen++
     assert.equal(me.role,'owner')
     if(r.request().method()==='POST'){
      const payload=r.request().postDataJSON();writes.push(payload)
      assert.deepEqual(Object.keys(payload).sort(),['id','permissions','revision','specialAdmin'])
      assert.equal(payload.id,user.id)
      assert.deepEqual(payload.permissions,{...defaults,managedMail:false})
      assert.equal(payload.specialAdmin,true)
      if(writes.length===1){
       assert.equal(payload.revision,0)
       snapshot={...snapshot,revision:1}
       return r.fulfill({status:409,json:{error:'revision_conflict'}})
      }
      assert.equal(payload.revision,1)
      snapshot={...snapshot,role:'admin',revision:2,specialAdmin:true,permissions:payload.permissions}
      return r.fulfill({json:snapshot})
     }
     return r.fulfill({json:{items:[
      {...owner,editable:false,revision:0,specialAdmin:false,permissions:defaults},
      {...admin,editable:false,revision:0,specialAdmin:false,permissions:defaults},
      snapshot
     ]}})
    }
    return r.fulfill({status:404,body:''})
   })
   const p=await context.newPage()
   p.setDefaultTimeout(7500)
   await p.goto(host+'/app')
   const nav=async k=>{
     await p.getByText(me.login,{exact:true}).first().waitFor({state:'attached'})
     if(width===360)await p.locator('[data-a="drawer"]:visible').click()
     await p.locator('#side .nav[data-a="nav:'+k+'"]').click()
   }
   if(me.role==='owner'){
    await nav('admin')
    await p.getByRole('heading',{name:'成员权限',exact:true}).waitFor()
    await p.getByText('站长不可修改',{exact:true}).waitFor()
    assert.equal(await p.getByRole('button',{name:'编辑权限',exact:true}).count(),1)
    const edit=async()=>{
     await p.getByRole('button',{name:'编辑权限',exact:true}).click()
     await p.getByText(/不会授予 GitHub 权限/).waitFor()
     await p.getByRole('checkbox',{name:/设为特殊管理员/}).check()
     assert.equal(await p.getByRole('checkbox',{name:/小组题库|题库/}).count(),0)
     await p.getByRole('checkbox',{name:/新版信箱/}).uncheck()
     await p.getByText(/功能尚未上线/).waitFor()
     await p.getByRole('button',{name:'保存权限',exact:true}).click()
    }
    await edit()
    await p.getByText('已刷新最新设置，请重新检查再保存。',{exact:true}).waitFor()
    await p.locator('dialog').waitFor({state:'hidden'})
    assert.equal(writes.length,1)
    await edit()
    await p.getByText('成员权限已保存。',{exact:true}).waitFor()
    await p.getByText(/特殊管理员 · 已关闭：新版信箱/).waitFor()
    assert.equal(writes.length,2)
    await nav('forum')
    await p.getByRole('button',{name:'发布讨论',exact:true}).click()
    await p.locator('dialog input[name=title]').fill('Synthetic permitted discussion')
    await p.locator('dialog textarea[name=text]').fill('Synthetic fixture description.')
    await p.getByRole('button',{name:'发布话题',exact:true}).click()
    await p.locator('dialog').waitFor({state:'hidden'})
    assert.equal(topics,1)
   }else if(me.role==='admin'){
    await nav('admin')
    assert.equal(await p.getByRole('heading',{name:'成员权限',exact:true}).count(),0)
    assert.equal(seen,0)
   }else{
    await nav('bank')
    const search=p.getByRole('textbox',{name:'搜索题目',exact:true})
    await search.fill('P6754')
    await p.getByRole('button',{name:/P6754 Private catalog fixture/}).click()
    await p.getByText('Authorized fixture statement text.',{exact:true}).waitFor()
    await p.getByRole('button',{name:'打开 IDE',exact:true}).click()
    await p.getByRole('button',{name:'归档代码',exact:true}).waitFor()
    await nav('forum')
    assert.equal(await p.getByRole('button',{name:'发布讨论',exact:true}).count(),0)
    await nav('mail')
    await p.getByRole('heading',{name:'新版信箱权限已关闭'}).waitFor()
    assert.ok(catalog>=1)
    assert.equal(seen,0)
   }
   await context.close()
  }
  console.log('Member permissions desktop/mobile: owner-only, protected roles, exact writes, 409 refresh, mail/discussion switches enforced; authenticated bank and archiving availability retained.')
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1})
