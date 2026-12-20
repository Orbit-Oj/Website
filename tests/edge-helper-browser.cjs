const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const {chromium,devices}=require('playwright-core')
const host='https://orbit-oj-auth-lab.pages.dev'
const testListing='https://microsoftedge.microsoft.com/addons/detail/orbit-oj-helper/'+'a'.repeat(32)
const app=(hasListing)=>readFileSync(hasListing?process.env.ORBIT_EDGE_LISTED:process.env.ORBIT_EDGE_UNLISTED)
const zip=readFileSync(process.env.ORBIT_HELPER_ZIP)
const desktopUA='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
async function render(browser,{listed,edge,mobile}){
  const device=mobile?devices['Pixel 7']:{viewport:{width:1280,height:820},userAgent:desktopUA+(edge?' Edg/131.0.0.0':'')}
  const context=await browser.newContext({...device,acceptDownloads:true,serviceWorkers:'block'})
  await context.route('**/*',async route=>{
    const {origin,pathname}=new URL(route.request().url())
    if(origin===host&&pathname==='/app')return route.fulfill({contentType:'text/html; charset=utf-8',body:app(listed)})
    if(origin===host&&pathname==='/orbit-oj-helper.zip')return route.fulfill({contentType:'application/zip',headers:{'content-disposition':'attachment; filename="Orbit-OJ-Helper.zip"'},body:zip})
    return route.fulfill({status:404,body:''})
  })
  const page=await context.newPage()
  await page.goto(host+'/app?fresh=1')
  return {context,page}
}
;(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME,headless:true})
  try{
    for(const [label,listed,edge,mobile] of [
      ['Edge with published URL',true,true,false],
      ['Edge without published URL',false,true,false],
      ['Chrome with published URL',true,false,false],
      ['Android with published URL',true,false,true],
    ]){
      const {context,page}=await render(browser,{listed,edge,mobile})
      let downloaded=false
      page.on('download',()=>{downloaded=true})
      const legacy=!mobile&&(!edge||!listed)
      const expectedDownload=legacy?page.waitForEvent('download'):null
      await page.getByRole('button',{name:'配置 Orbit OJ Helper',exact:true}).click()
      if(mobile){
        await page.getByText('本机助手需要电脑 Chrome 或 Edge。',{exact:false}).waitFor()
      }else if(edge&&listed){
        const link=page.getByRole('link',{name:'在 Edge 加载项安装'})
        await link.waitFor()
        assert.equal(await link.getAttribute('href'),testListing)
        assert.equal(await page.getByRole('link',{name:'改用 ZIP'}).getAttribute('href'),'/orbit-oj-helper.zip')
        await page.getByText('停用它，不要卸载',{exact:false}).waitFor()
      }else{
        assert.equal((await expectedDownload).suggestedFilename(),'Orbit-OJ-Helper.zip')
        assert.equal(await page.getByRole('link',{name:'在 Edge 加载项安装'}).count(),0)
        assert.equal(await page.getByRole('link',{name:'下载 / 更新助手'}).getAttribute('href'),'/orbit-oj-helper.zip')
      }
      assert.equal(downloaded,legacy,label)
      console.log('PASS '+label)
      await context.close()
    }
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
