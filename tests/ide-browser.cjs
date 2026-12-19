const assert=require('node:assert/strict')
const {createServer}=require('node:http')
const {readFileSync}=require('node:fs')
const {chromium}=require('playwright-core')
const fixture=`
self.onmessage=({data:{id,source,cases}})=>{
  if(source.includes('SLOW'))return
  if(source.includes('BAD'))return postMessage({id,type:'result',compile:{exitCode:1,stderr:'<img src=x onerror=alert(1)>'},results:[]})
  postMessage({id,type:'result',compile:{exitCode:0},results:cases.map(c=>({exitCode:0,stdout: source.includes('DIFF')?'bad':c.expected??c.input,stderr:''}))})
}
`
;(async()=>{
  const server=createServer((req,res)=>{
    if(new URL(req.url,'http://localhost').pathname==='/ide-runner.js'){res.setHeader('Content-Type','text/javascript');return res.end(fixture)}
    if(req.url==='/'){res.setHeader('Content-Type','text/html');return res.end(readFileSync('index.html'))}
    res.statusCode=404;res.end()
  })
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  let browser
  try{
    browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',headless:true,args:['--no-sandbox']})
    for(const width of [1280,360]){
      const p=await browser.newPage({viewport:{width,height:850}}),errors=[]
      p.on('pageerror',e=>errors.push(e.message))
      await p.goto('http://127.0.0.1:'+server.address().port)
      const click=a=>p.locator('[data-a="'+a+'"]:visible').first().click()
      await click('zone:0');await click('task:O1001')
      await p.locator('.story').waitFor()
      assert(!await p.locator('#taskIdePanel').isVisible())
      await click('openIde')
      await p.locator('#ideLocal').waitFor()
      assert.equal(await p.evaluate(()=>document.activeElement.id),'code')
      const sb=await p.locator('.story').boundingBox(),ib=await p.locator('#taskIdePanel').boundingBox()
      if(width===1280) assert(ib.x>=sb.x+sb.width)
      else assert(ib.y>=sb.y+sb.height)
      await p.locator('#code').fill('saved draft')
      await click('closeIde')
      assert(!await p.locator('#taskIdePanel').isVisible())
      await click('part:1')
      assert(!await p.locator('#taskIdePanel').isVisible())
      await click('part:0')
      await click('openIde')
      assert.equal(await p.locator('#code').inputValue(),'saved draft')
      assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
      await click('ideSamples');await p.getByText('样例 1 · 输出一致').waitFor()
      await p.locator('#ideInput').fill('hello')
      await click('ideCustom');await p.locator('#ideResults pre').filter({hasText:'hello'}).waitFor()
      await p.locator('#code').fill('DIFF')
      await click('ideSamples');await p.getByText('样例 1 · 输出不同').waitFor()
      await p.locator('#ideResults pre').filter({hasText:'第 1 行不同'}).waitFor()
      await p.locator('#code').fill('BAD')
      await click('ideCustom');await p.getByText('编译失败',{exact:true}).waitFor()
      assert.equal(await p.locator('#ideResults img').count(),0)
      await p.locator('#code').fill('SLOW')
      await click('ideCustom');await click('ideStop')
      assert.equal(await p.locator('#ideStatus').textContent(),'已停止本地测试。')
      assert.deepEqual(errors,[])
      await p.close()
    }
    console.log('Local IDE UI fixture: desktop + mobile passed')
  }finally{try{await browser?.close()}finally{server.close()}}
})().catch(error=>{console.error(error);process.exitCode=1})
