
const assert=require('node:assert/strict')
const {readFileSync,mkdtempSync,rmSync}=require('node:fs')
const {tmpdir}=require('node:os')
const {resolve,join}=require('node:path')
const {chromium,devices}=require('playwright-core')
const app=readFileSync(process.env.ORBIT_PREVIEW), zip=readFileSync(process.env.ORBIT_HELPER_ZIP)
const host='https://orbit-oj-auth-lab.pages.dev'
const version=JSON.parse(readFileSync(resolve(__dirname,'../extension/manifest.json'))).version
const options={executablePath:process.env.CHROME,headless:true,serviceWorkers:'block'}
async function fixture(context, simulateVersion){
  await context.route(host+'/**',async route=>{
    const path=new URL(route.request().url()).pathname
    if(path==='/app')return route.fulfill({contentType:'text/html; charset=utf-8',body:app})
    if(path==='/orbit-oj-helper.zip')return route.fulfill({status:200,headers:{'content-type':'application/zip','content-disposition':'attachment; filename="Orbit-OJ-Helper.zip"'},body:zip})
    return route.fulfill({status:404,body:''})
  })
  const p=await context.newPage()
  p.setDefaultTimeout(7000)
  if(simulateVersion)await p.addInitScript({content:"const chrome={runtime:{getManifest:()=>({version:"+JSON.stringify(simulateVersion)+"}),onMessage:{addListener(){}}}};"+readFileSync(resolve(__dirname,'../extension/bridge.js'),'utf8')})
  await p.goto(host+'/app?fresh=1')
  return p
}
;(async()=>{
  const browser=await chromium.launch(options)
  try{
    const desktop=await browser.newContext({acceptDownloads:true,viewport:{width:1280,height:820}})
    const p=await fixture(desktop)
    const download=p.waitForEvent('download')
    await p.getByRole('button',{name:'配置 Orbit OJ Helper',exact:true}).click()
    assert.equal((await download).suggestedFilename(),'Orbit-OJ-Helper.zip')
    await p.getByText('未检测到新版助手。',{exact:false}).waitFor()
    assert.equal(await p.getByRole('link',{name:'下载 / 更新助手'}).getAttribute('href'),'/orbit-oj-helper.zip')
    await p.getByRole('button',{name:'重新检测'}).click()
    await p.getByRole('button',{name:'重新检测'}).waitFor()
    await desktop.close()

    const mobile=await browser.newContext({...devices['Pixel 7'],acceptDownloads:true})
    const m=await fixture(mobile)
    let mobileDownload=false
    m.on('download',()=>{mobileDownload=true})
    await m.getByRole('button',{name:'配置 Orbit OJ Helper',exact:true}).click()
    await m.getByText('本机助手需要电脑 Chrome 或 Edge。',{exact:false}).waitFor()
    assert.equal(await m.getByRole('link',{name:'下载 / 更新助手'}).count(),0)
    assert.equal(mobileDownload,false)
    await mobile.close()
    for(const fake of [version,'0.7.0']){
      const c=await browser.newContext({acceptDownloads:true})
      const simulated=await fixture(c,fake)
      const release=fake!==version?simulated.waitForEvent('download'):Promise.resolve(null)
      await simulated.getByRole('button',{name:'配置 Orbit OJ Helper',exact:true}).click()
      await simulated.getByText(fake===version?'已连接 Orbit OJ Helper '+version+'，无需额外配置。':'已检测到 0.7.0，请更新本机助手。',{exact:true}).waitFor()
      await release
      await c.close()
    }
  }finally{await browser.close()}

  console.log('Helper: desktop download, Android instructions, and current/outdated responses using actual bridge code with mocked runtime passed.')
  if(process.env.ORBIT_TEST_FULL_EXT!=='1')return
  const path=mkdtempSync(join(tmpdir(),'orbit-helper-browser-'))
  const extension=resolve(__dirname,'../extension')
  const context=await chromium.launchPersistentContext(path,{...options,channel:'chromium',args:['--disable-extensions-except='+extension,'--load-extension='+extension]})
  try{
    const p=await fixture(context)
    let downloaded=false
    p.on('download',()=>{downloaded=true})
    await p.getByRole('button',{name:'配置 Orbit OJ Helper',exact:true}).click()
    await p.getByText('已连接 Orbit OJ Helper '+version+'，无需额外配置。',{exact:true}).waitFor()
    assert.equal(downloaded,false)
    assert.equal(context.pages().filter(x=>/^https?:/.test(x.url())).length,1,'configuration never opens another site')
  }finally{await context.close();rmSync(path,{recursive:true,force:true})}
  console.log('Helper: desktop downloads, Android shows instructions, actual loaded extension auto-connects.')
})().catch(error=>{console.error(error);process.exitCode=1})
