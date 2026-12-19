const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const {chromium}=require('playwright-core')
;(async()=>{
 const app=readFileSync(process.env.ORBIT_PREVIEW), host='https://orbit-auth-preview.test'
 const browser=await chromium.launch({executablePath:process.env.CHROME,headless:true})
 try{
  for(const [role,width] of [['owner',1280],['owner',360],['admin',360],['member',1280]]){
   const context=await browser.newContext({viewport:{width,height:820}})
   const me={id:'42',login:'fixture-'+role,role}
   let enrollment='pending', binding='pending', reads=0, writes=0, bindingWrites=0
   await context.route('https://**/*',async r=>{
    const url=new URL(r.request().url()),path=url.pathname
    if(url.origin!==host)return r.fulfill({status:404,body:''})
    if(path==='/app')return r.fulfill({contentType:'text/html',body:app})
    if(path==='/api/me')return r.fulfill({json:{login:me.login,role,submissionsWrite:true,enrollmentAdmin:role==='owner'}})
    if(path==='/api/oj/profile')return r.fulfill({json:{me,roster:{members:[me,{id:'96',login:'fixture-member-two',role:'member'}]}}})
    if(path==='/api/oj/catalog')return r.fulfill({json:{items:[]}})
    if(path==='/api/oj/records')return r.fulfill({json:{records:{},bindings:role==='member'||binding!=='pending'?{}:{'96:cf':{id:'bindfixture',by:'96',oj:'cf',handle:'fixture_cf',status:'pending'}}}})
    if(path==='/api/oj/submissions'){
      bindingWrites++; const payload=r.request().postDataJSON()
      assert.equal(payload.op,'review');assert.deepEqual(payload.p,{ticket:'bindfixture',accept:true})
      binding='approved';return r.fulfill({json:{summary:'绑定审核完成'}})
    }
    if(path==='/api/oj/enrollment'){
      assert.equal(role,'owner')
      if(r.request().method()==='POST'){
        const data=r.request().postDataJSON(); assert.deepEqual(data,{id:'97',action:'approve'})
        writes++;enrollment='approved';return r.fulfill({json:{id:'97',state:'approved'}})
      }
      reads++;return r.fulfill({json:{items:[{id:'97',login:'sample-applicant',state:enrollment,requestedAt:1780000000}]}})
    }
    return r.fulfill({status:404,body:''})
   })
   const p=await context.newPage()
   p.setDefaultTimeout(7500)
   await p.goto(host+'/app')
   const nav=p.locator('#side [data-a="nav:admin"]')
   await p.getByText('fixture-'+role,{exact:true}).first().waitFor({state:'attached'})
   if(width===360)await p.locator('[data-a="drawer"]:visible').click()
   if(role==='member')assert.equal(await nav.count(),0)
   else{
     await nav.click()
     await p.getByRole('heading',{name:'管理后台'}).waitFor()
     await p.getByRole('heading',{name:'OJ 绑定审核'}).waitFor()
     await p.getByText('fixture_cf',{exact:false}).last().waitFor()
     if(role==='owner'){
       await p.getByText('@sample-applicant',{exact:true}).waitFor()
       await p.getByRole('button',{name:'批准加入',exact:true}).click()
       await p.getByRole('dialog').getByRole('button',{name:'批准加入',exact:true}).click()
       await p.getByText('已批准加入。',{exact:true}).waitFor()
       await p.getByRole('button',{name:'已加入',exact:true}).click()
       await p.getByText('@sample-applicant',{exact:true}).waitFor()
       assert.equal(writes,1);assert.equal(reads,2)
     }else{
       assert.equal(await p.getByRole('heading',{name:'成员申请'}).count(),0)
       await p.getByRole('button',{name:'核对通过',exact:true}).click()
       await p.getByText('暂无待审核的 OJ 绑定。',{exact:true}).waitFor()
       assert.equal(bindingWrites,1)
     }
   }
   if(role!=='owner')assert.equal(reads,0)
   console.log(role,width,'passed')
   await context.close()
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
