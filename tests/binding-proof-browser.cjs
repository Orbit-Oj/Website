const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const {chromium}=require('playwright-core')
;(async()=>{
 const app=readFileSync(process.env.ORBIT_PREVIEW),host='https://orbit-auth-preview.test'
 const id='ccee8eaf-a481-4317-a2d9-8022ae096163'
 const member={id:'42',login:'fixture-member',role:'member'}
 const b={id,by:member.id,oj:'cf',handle:'fixture_cf',status:'pending',at:new Date().toISOString()}
 const browser=await chromium.launch({executablePath:process.env.CHROME,headless:true,args:['--no-sandbox']})
 try{
  for(const width of [360,1280]){
   const context=await browser.newContext({viewport:{width,height:820}})
   let checks=0,approved=false,manual=false
   await context.route('https://**/*',async r=>{
    const url=new URL(r.request().url()),path=url.pathname
    if(url.origin!==host)return r.fulfill({status:404,body:''})
    if(path==='/app')return r.fulfill({contentType:'text/html',body:app})
    if(path==='/api/me')return r.fulfill({json:{login:member.login,role:member.role,submissionsWrite:true,bindingProof:true}})
    if(path==='/api/oj/profile')return r.fulfill({json:{me:{...member,links:{}},roster:{members:[member]}}})
    if(path==='/api/oj/records')return r.fulfill({json:{records:{},bindings:{'42:cf':{...b,status:approved?'approved':'pending',manualRequested:manual}}}})
    if(path==='/api/oj/binding-proof'){
     assert.equal(r.request().method(),'POST')
     const payload=r.request().postDataJSON()
     if(payload.action==='manual'){
      assert.deepEqual(payload,{ticket:id,action:'manual'})
      manual=true
      return r.fulfill({json:{requested:true}})
     }
     assert.deepEqual(payload,{ticket:id})
     approved=++checks===2
     return r.fulfill({json:{matched:approved,bound:approved}})
    }
    return r.fulfill({status:404,body:''})
   })
   const p=await context.newPage()
   p.setDefaultTimeout(7500)
   await p.goto(host+'/app')
   await p.locator('[data-a="bind:cf"]').filter({hasText:'查看'}).click()
   await p.getByText('ORBIT-'+id,{exact:true}).waitFor()
   const button=p.getByRole('button',{name:'检查并绑定'})
   await button.click()
   await p.getByText('没有读到匹配的校验码。请检查字段，或提交人工核对。',{exact:true}).waitFor()
   assert.equal(manual,false)
   await p.getByRole('button',{name:'提交人工核对'}).click()
   await p.getByText('已提交人工核对，也可以继续自助检查。',{exact:true}).waitFor()
   await button.click()
   await p.getByRole('button',{name:'解除绑定'}).waitFor()
   assert.equal(checks,2)
   assert.equal(await p.getByRole('button',{name:'撤回申请'}).count(),0)
   // Binding success redraws the modal before the toast arrives. It must
   // enter the native dialog's top layer, not remain under its blurred backdrop.
   const inside=p.locator('#modal[open] > #toast')
   await inside.getByText('校验通过，已自动绑定。',{exact:true}).waitFor()
   assert.equal(await p.locator('#toast').count(),1)
   const paint=await inside.evaluate(e=>{
    const t=e.getBoundingClientRect(),d=e.parentElement.getBoundingClientRect(),s=getComputedStyle(e)
    return {inBounds:t.left>=d.left&&t.right<=d.right&&t.top>=d.top&&t.bottom<=d.bottom,
      position:s.position,background:s.backgroundColor,color:s.color,
      backdrop:getComputedStyle(e.parentElement,'::backdrop').backdropFilter}
   })
   assert.equal(paint.inBounds,true)
   assert.equal(paint.position,'sticky')
   assert.equal(paint.background,'rgb(21, 35, 69)')
   assert.equal(paint.color,'rgb(255, 255, 255)')
   assert.match(paint.backdrop,/blur/)
   await p.keyboard.press('Escape')
   const outside=p.locator('body > #toast')
   await outside.getByText('校验通过，已自动绑定。',{exact:true}).waitFor()
   assert.equal(await outside.evaluate(el=>getComputedStyle(el).position),'fixed')
   await p.locator('[data-a="bind:cf"]').filter({hasText:'管理'}).click()
   await inside.getByText('校验通过，已自动绑定。',{exact:true}).waitFor()
   assert.equal(await p.locator('#toast').count(),1)
   await context.close()
   console.log(width+'px: live status stays crisp in dialog, moves back on close, and survives reopen')
  }
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1})
