const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const {gzipSync}=require('node:zlib')
const {createHash}=require('node:crypto')
const {chromium}=require('playwright-core')
;(async()=>{
 const app=readFileSync(process.env.ORBIT_PREVIEW),host='https://orbit-auth-preview.test'
 const me={id:'42',login:'fixture-member',role:'member'}
 const lg={id:'P1001',title:'A+B 索引题',oj:'lg',level:'入门',tags:['数学'],url:'https://www.luogu.com.cn/problem/P1001'}
 const cf={id:'CF4A',title:'Watermelon Fixture',oj:'cf',level:'800',tags:['数学'],url:'https://codeforces.com/problemset/problem/4/A'}
 const zipped=x=>gzipSync(JSON.stringify(x))
 const digest=x=>createHash('sha256').update(x).digest('hex')
 const packet=zipped({P1001:{detail:{body:'仅在打开题目后加载的题面。',samples:[['1 2','3']]}}})
 const partLG=zipped([{...lg,packet:{file:'catalog/text/lg-00.json.gz',sha256:digest(packet),detail:true,solution:false}}])
 const partCF=zipped([cf])
 const manifest={version:2,count:2,items:[],parts:[{file:'catalog/lg-0.json.gz',count:1,sha256:digest(partLG)},{file:'catalog/cf-0.json.gz',count:1,sha256:digest(partCF)}]}
 const binary=zipped({version:1,items:[lg,cf]})
 const browser=await chromium.launch({executablePath:process.env.CHROME,headless:true})
 try{
  for(const [width,permission] of [[360,true],[1280,false]]){
   const context=await browser.newContext({viewport:{width,height:820}})
   let mailCalls=0, releaseMail
   const blockedMail=new Promise(r=>releaseMail=r), privatePaths=[]
   await context.route('https://**/*',async r=>{
    const url=new URL(r.request().url()),path=url.pathname
    if(url.origin!==host)return r.fulfill({status:404,body:''})
    if(path==='/app')return r.fulfill({contentType:'text/html; charset=utf-8',body:app})
    if(path==='/public-index.bin')return r.fulfill({contentType:'application/octet-stream',body:binary})
    if(path==='/api/oj/profile')return r.fulfill({json:{me,roster:{members:[me]}}})
    if(path==='/api/me')return r.fulfill({json:{login:me.login,role:me.role,submissionsWrite:true,mailPreview:permission}})
    if(path==='/api/oj/records')return r.fulfill({json:{records:{}}})
    if(path==='/api/oj/mail'){
     mailCalls++; if(permission)await blockedMail
     return r.fulfill({json:{keys:{},threads:{},done:{}}})
    }
    if(path.startsWith('/api/oj/catalog'))privatePaths.push(path)
    if(path==='/api/oj/catalog')return r.fulfill({json:manifest})
    if(path.endsWith('/catalog/lg-0.json.gz'))return r.fulfill({body:partLG})
    if(path.endsWith('/catalog/cf-0.json.gz'))return r.fulfill({body:partCF})
    if(path.endsWith('/catalog/text/lg-00.json.gz'))return r.fulfill({body:packet})
    return r.fulfill({status:404,body:''})
   })
   const p=await context.newPage()
   p.setDefaultTimeout(7500)
   const nav=async k=>{if(width===360)await p.locator('[data-a="drawer"]:visible').click();await p.locator('#side .nav[data-a="nav:'+k+'"]').click()}
   await p.goto(host+'/app')
   await nav('mail')
   if(permission){
    await p.getByRole('heading',{name:'正在读取信箱'}).waitFor()
    releaseMail()
    await p.getByRole('button',{name:'生成个人密钥'}).waitFor()
    assert.equal(mailCalls,1)
   }else{
    await p.getByRole('heading',{name:'当前账号未开通信箱'}).waitFor()
    assert.equal(mailCalls,0)
   }
   await nav('bank')
   const task=p.getByRole('button',{name:/P1001 A\+B 索引题/})
   await task.waitFor()
   assert.deepEqual(privatePaths,[])
   await task.click()
   await p.getByText('仅在打开题目后加载的题面。',{exact:true}).waitFor()
   assert.deepEqual(privatePaths, ['/api/oj/catalog','/api/oj/catalog-file/catalog/lg-0.json.gz','/api/oj/catalog-file/catalog/text/lg-00.json.gz'])
   await context.close()
   console.log(width,'public index first, one judge only, mail nav and permission state verified')
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
