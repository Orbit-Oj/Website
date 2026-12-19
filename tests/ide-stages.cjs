const assert=require('node:assert/strict')
const {createServer}=require('node:http')
const {readFileSync}=require('node:fs')
const {chromium}=require('playwright-core')

const genuineWorker=readFileSync('ide-runner.js','utf8')
assert.ok(genuineWorker.includes('compileIdleMs: 45000'))
const worker=genuineWorker.replace('compileIdleMs: 45000','compileIdleMs: 1000')
const bundle=mode=>`
export const version='22.0.0-git20695-13'
export class Exit extends Error {constructor(code){super('fixture');this.code=code}}
export async function runClang(args,files,options){
  if(args===null){
    options.fetchProgress({doneLength:1024*1024,totalLength:8*1024*1024})
    if(${JSON.stringify(mode)}==='stalled')return new Promise(()=>{})
    await new Promise(resolve=>setTimeout(resolve,200))
    options.fetchProgress({doneLength:8*1024*1024,totalLength:8*1024*1024})
    return
  }
  await new Promise(resolve=>setTimeout(resolve,300))
  options.stderr(new TextEncoder().encode('fixture compiler error'))
  throw new Exit(1)
}
`
;(async()=>{
  let mode='missing'
  const server=createServer((req,res)=>{
    const {pathname}=new URL(req.url,'http://127.0.0.1')
    if(pathname==='/ide-runner.js'){
      res.setHeader('Content-Type','text/javascript')
      res.setHeader('Cache-Control','no-store')
      return res.end(mode==='silent'?'self.onmessage=()=>{}':worker)
    }
    if(pathname.endsWith('/bundle.js')){
      res.setHeader('Cache-Control','no-store')
      if(mode==='missing'){res.writeHead(503).end();return}
      res.setHeader('Content-Type','text/javascript')
      return res.end(bundle(mode))
    }
    if(pathname==='/'){res.setHeader('Content-Type','text/html');return res.end(readFileSync('index.html'))}
    res.statusCode=404;res.end()
  })
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  let browser
  try{
    browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',headless:true,args:['--no-sandbox']})
    const page=await browser.newPage({viewport:{width:360,height:850}})
    await page.route('https://**/*',route=>route.abort())
    await page.goto('http://127.0.0.1:'+server.address().port)
    const click=a=>page.locator('[data-a="'+a+'"]:visible').first().click()
    await click('zone:0');await click('task:O1001');await click('openIde')
    await page.locator('#code').fill('int main(){return 0;}')
    const status=pattern=>page.locator('#ideStatus').filter({hasText:pattern}).waitFor()
    const canRetry=()=>page.locator('[data-a=ideCustom]:enabled').waitFor()
    await click('ideCustom')
    await status(/无法加载本站 C\+\+17 编译器文件/)
    await canRetry()

    mode='stalled'
    await click('ideCustom')
    await status(/正在加载 C\+\+17 编译器资源 12%/)
    await status(/45 秒没有进展.*不代表代码有误/)
    await canRetry()

    mode='working'
    await click('ideCustom')
    await status(/正在本机编译 C\+\+17/)
    await status(/编译未通过/)
    assert.equal(await page.locator('#ideResults pre').textContent(),'fixture compiler error')
    await canRetry()

    mode='silent'
    await page.clock.install()
    await click('ideCustom')
    await page.clock.fastForward(25001)
    await status(/Worker 启动超过 25 秒/)
    await canRetry()
    console.log('IDE status stages: missing asset, stalled resource, compile error and silent startup passed at 360 px.')
  }finally{try{await browser?.close()}finally{server.close()}}
})().catch(error=>{console.error(error);process.exitCode=1})
