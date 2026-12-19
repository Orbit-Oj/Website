const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const {chromium}=require('playwright-core')
;(async()=>{
 const app=readFileSync(process.env.ORBIT_PREVIEW),host='https://orbit-auth-preview.test'
 const at='https://atcoder.jp/contests/abc350/submit?taskScreenName=abc350_f'
 const member={id:'42',login:'fixture-member',role:'member'}
 const browser=await chromium.launch({executablePath:process.env.CHROME,headless:true})
 try{
  for(const width of [360,1280]){
   const context=await browser.newContext({viewport:{width,height:820}})
   const requests=[]
   let saved=false
   await context.route('https://**/*',async r=>{
    const url=new URL(r.request().url()),path=url.pathname
    if(url.href===at){
     assert.equal(r.request().method(),'GET')
     assert.equal(r.request().postData(),null)
     return r.fulfill({contentType:'text/html',body:'<h1>AtCoder submit fixture</h1>'})
    }
    if(url.origin!==host)return r.fulfill({status:404,body:''})
    if(path==='/app')return r.fulfill({contentType:'text/html',body:app})
    if(path==='/api/me')return r.fulfill({json:{login:member.login,role:member.role,submissionsWrite:true,atResults:true}})
    if(path==='/api/oj/profile')return r.fulfill({json:{me:{...member,links:{at:'fixture_at'}},roster:{members:[member]}}})
    if(path==='/api/oj/catalog')return r.fulfill({json:{items:[{id:'ABC350F',title:'AtCoder fixture',oj:'at',level:'1200',tags:[],url:'https://atcoder.jp/contests/abc350/tasks/abc350_f'}]}})
    if(path==='/api/oj/atcoder-results'){
     const p=r.request().postDataJSON();requests.push(p)
     assert.deepEqual(Object.keys(p).sort(),['contest','id','since','task'])
     assert.equal(p.task,'abc350_f');assert.equal(p.contest,'abc350')
     saved=true
     return r.fulfill({json:{count:1,pending:false,summary:'新增 1 条'}})
    }
    if(path==='/api/oj/records')return r.fulfill({json:{records:saved?{'at-123':{oj:'at',task:'abc350_f',result:'AC',handle:'fixture_at',language:'C++17',time:new Date().toISOString(),origin:'query',score:550}}:{}}})
    return r.fulfill({status:404,body:''})
   })
   const p=await context.newPage()
   p.setDefaultTimeout(7500)
   await p.goto(host+'/app')
   const nav=async k=>{if(width===360)await p.locator('[data-a="drawer"]:visible').click();await p.locator('#side .nav[data-a="nav:'+k+'"]').click()}
   await nav('bank')
   await p.getByRole('button',{name:/ABC350F AtCoder fixture/}).click()
   await p.getByRole('button',{name:'打开 IDE',exact:true}).click()
   const [tab]=await Promise.all([p.waitForEvent('popup'),p.getByRole('link',{name:'复制并去 AtCoder 提交'}).click()])
   await tab.getByRole('heading',{name:'AtCoder submit fixture'}).waitFor()
   await tab.close()
   const sync=p.getByRole('button',{name:'同步刚才的 AtCoder 提交',exact:true})
   await sync.first().click()
   await p.getByText('新增 1 条',{exact:true}).waitFor()
   await nav('logs')
   await p.getByText('550 分',{exact:false}).first().waitFor()
   assert.equal(requests.length,1)
   console.log(width+'px: left submitted verification on AtCoder, then stored public result')
   await context.close()
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
