const assert=require('node:assert/strict')
const {createServer}=require('node:http')
const {readFileSync}=require('node:fs')
const {resolve,join}=require('node:path')
const {chromium}=require('playwright-core')

// Synthetic text covering the imported Luogu field shapes without copying a real statement.
const statement=[
  'First paragraph with **outer *inner* and $a+b$**.',
  '',
  'Second paragraph with [safe source](https://www.luogu.com.cn/problem/P1001).',
  '',
  '1. First ordered item',
  '2. Second ordered item',
  '',
  '> Quoted sentence with **emphasis**.',
  '',
  '\x60\x60\x60cpp',
  'if (a < b) { return 7; }',
  '// $not_math$ and **not bold** in fenced code',
  '\x60\x60\x60',
  '',
  '| Header | Value |',
  '| --- | ---: |',
  '| One | **Two** |',
  '',
  '<script>window.__rawHTMLWasRun=true</script>',
  '<img src="https://invalid.example/should-not-fetch.png" onerror="window.__rawHTMLWasRun=true">',
  '',
  '[unsafe](JaVaScRiPt:alert%281%29) and [encoded](jav&#x61;script:alert%281%29).',
].join('\n')
const sampleIn='7 11\n<literal input>'
const sampleOut='18\n& literal output'
const item={id:'P1001',oj:'lg',title:'A+B Problem',level:'入门',tags:['fixture'],
  url:'https://www.luogu.com.cn/problem/P1001',
  detail:{body:statement,input:'Read two integers.',output:'Write one integer.',samples:[[sampleIn,sampleOut]]}}

async function main(){
  const root=resolve(process.env.ORBIT_ROOT||'.')
  const index=readFileSync(join(root,'index.html'))
  const server=createServer((req,res)=>{
    if(req.url!=='/'){res.writeHead(404).end();return}
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'})
    res.end(index)
  })
  await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok)})
  const url='http://127.0.0.1:'+server.address().port+'/'
  let browser
  try{
    browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/google-chrome',headless:true})
    for(const width of [1280,360]){
      const page=await browser.newPage({viewport:{width,height:width===360?800:900}})
      try{
        const network=[],errors=[]
        page.on('pageerror',error=>errors.push(String(error)))
        await page.route('https://**/*',route=>{
          const requestUrl=new URL(route.request().url())
          if(requestUrl.hostname==='api.github.com'&&requestUrl.pathname.startsWith('/repos/Orbit-Oj/Releases/')){
            const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'GET, OPTIONS'}
            return route.request().method()==='OPTIONS'?route.fulfill({status:200,headers}):route.fulfill({headers,json:{schema:1,versions:[]}})
          }
          network.push(requestUrl.href);return route.abort()
        })
        await page.goto(url)
        if(width===360)await page.locator('[data-a="drawer"]').click()
        await page.locator('#side .nav[data-a="nav:bank"]').click()
        await page.locator('[data-a="pack"]:visible').click()
        await page.locator('dialog input[name=json]').setInputFiles({
          name:'statement-fixture.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({items:[item]}))
        })
        await page.locator('dialog button[type=submit]').click()
        await page.locator('dialog').waitFor({state:'hidden',timeout:15000})
        await page.locator('#q').fill('P1001')
        await page.locator('[data-a="task:P1001"]:visible').first().click()
        const title=page.locator('#view .story h1')
        assert.match((await title.innerText()).replace(/\s+/g,' '),/^P1001(?:\s+[·–—-])?\s+A\+B Problem$/)
        const prose=page.locator('#body .prose').first()
        await prose.locator('p').filter({hasText:'First paragraph'}).waitFor()
        assert.equal(await prose.locator('p').filter({hasText:'Second paragraph'}).count(),1)
        assert.deepEqual(await prose.locator('ol > li').allTextContents(),['First ordered item','Second ordered item'])
        assert.match(await prose.locator('blockquote').innerText(),/Quoted sentence/)
        assert.equal(await prose.locator('strong em').textContent(),'inner')
        assert.equal(await prose.locator('strong math').count(),1)
        assert.match(await prose.locator('pre').textContent(),/if \(a < b\) \{ return 7; \}/)
        assert.match(await prose.locator('pre').textContent(),/\$not_math\$ and \*\*not bold\*\*/)
        assert.equal(await prose.locator('pre math,pre strong').count(),0)
        assert.deepEqual(await prose.locator('table thead th').allTextContents(),['Header','Value'])
        assert.deepEqual(await prose.locator('table tbody td').allTextContents(),['One','Two'])
        assert.equal(await prose.getByRole('link',{name:'safe source'}).getAttribute('href'),'https://www.luogu.com.cn/problem/P1001')
        assert.equal(await prose.locator('script,img,[onerror]').count(),0,'untrusted statement HTML is inert')
        assert.equal(await page.evaluate(()=>window.__rawHTMLWasRun),undefined)
        const hrefs=await prose.locator('a').evaluateAll(anchors=>anchors.map(a=>a.href))
        assert.ok(hrefs.every(href=>new URL(href).protocol==='https:'),'no unsafe URL schemes may become links')
        assert.equal(await page.getByRole('heading',{name:'样例输入 1',exact:true}).locator('xpath=following-sibling::*[1]').textContent(),sampleIn)
        assert.equal(await page.getByRole('heading',{name:'样例输出 1',exact:true}).locator('xpath=following-sibling::*[1]').textContent(),sampleOut)
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'statement should not push the page beyond the viewport')
        assert.deepEqual(network,[])
        assert.deepEqual(errors,[])
        console.log('Statement rendering PASS at '+width+'px.')
      }finally{await page.close()}
    }
  }finally{
    await browser?.close()
    await new Promise(ok=>server.close(ok))
  }
}

main().catch(e=>{console.error(e);process.exitCode=1})
