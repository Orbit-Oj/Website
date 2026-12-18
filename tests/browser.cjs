const {chromium}=require('playwright-core')
const {pathToFileURL}=require('node:url')
const {resolve}=require('node:path')
const assert=require('node:assert/strict')
;(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/google-chrome',headless:true})
  try{
    for(const width of [360,1280]){
      const p=await browser.newPage({viewport:{width,height:width===360?800:900}})
      p.setDefaultTimeout(4500)
      const errors=[],commands=[]
      p.on('pageerror',err=>errors.push(String(err)))
      let role='member'
      await p.route('https://api.github.com/**',route=>{
        const url=new URL(route.request().url()),r=url.pathname.split('/'),repo=r[3],file=r.slice(5).join('/')
        const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'GET, POST, OPTIONS'}
        if(route.request().method()==='OPTIONS')return route.fulfill({status:200,headers})
        let json
        if(url.pathname==='/user')json={id:123}
        else if(r[4]==='issues'){
          const msg=route.request().postDataJSON()
          commands.push(JSON.parse(Buffer.from(msg.body.slice(9),'base64').toString()))
          json={number:1}
        }
        else if(!file)json={private:true,full_name:'Orbit-Oj/'+repo,permissions:{push:false}}
        else if(repo==='Releases')json={schema:1,versions:[]}
        else if(repo==='Users')json={members:[{login:'tester',id:'123',role,links:{}}]}
        else if(repo==='Database')json={items:[{id:'CF4A',oj:'cf',title:'Watermelon',level:'800',url:'https://codeforces.com/problemset/problem/4/A',tags:['数学']}]}
        else if(repo==='Mail')json={threads:{},keys:{},done:{}}
        else json={records:{},sync:{},done:{}}
        return route.fulfill({headers,json})
      })
      const click=a=>p.locator('[data-a="'+a+'"]:visible').first().click()
      const within=async()=>assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
      await p.goto(pathToFileURL(resolve('index.html')).href)
      await within();assert.equal(await p.locator('.row .name').count(),5)
      await p.screenshot({path:'orbit-'+width+'.png'})
      await p.locator('#q').fill('前缀和')
      assert.equal(await p.locator('.row .name').count(),1)
      await click('fav:O1001');await click('task:O1001');await within()
      await p.locator('#code').fill('int main(){return 0;}')
      await click('part:1');await p.reload();await click('task:O1001')
      assert.equal(await p.locator('#code').inputValue(),'int main(){return 0;}')
      await click('nav:bank')
      for(role of ['member','admin']){
        await click('login');await p.fill('input[name=token]','github_pat_'+'fixture')
        await p.locator('dialog button[type=submit]').click()
        await p.locator('dialog').waitFor({state:'hidden'})
        await click('nav:bank');await p.fill('#q','CF4A');await click('task:CF4A')
        await p.fill('#code','int main(){}')
        await click('archive');await p.locator('dialog button[type=submit]').click()
        await p.locator('dialog').waitFor({state:'hidden'})
        assert.equal(commands.at(-1).op,'record');assert.equal(commands.at(-1).p.code,'int main(){}')
        await click('nav:logs');await within();assert.equal(await p.locator('[data-a=import]').count(),role==='member'?0:1)
        await click('nav:mail');await within()
        await click('nav:user');await within()
        assert(!await p.evaluate(()=>JSON.stringify(localStorage).includes('github_pat_')))
        await click('logout')
      }
      assert.equal(await p.locator('.row .name').count(),5)
      assert.deepEqual(errors,[])
      console.log(width,'px OK')
      await p.close()
    }
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1})
