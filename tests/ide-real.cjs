const assert = require('node:assert/strict')
const {createServer} = require('node:http')
const {createReadStream, existsSync, statSync} = require('node:fs')
const {resolve, sep} = require('node:path')
const {chromium} = require('playwright-core')

const root = resolve(__dirname, '..')
const types = {'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.wasm':'application/wasm','.json':'application/json'}
const ext = name => name.slice(name.lastIndexOf('.'))
const server = createServer((req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname
  const path = resolve(root, '.'+(pathname==='/'?'/index.html':pathname))
  if (!path.startsWith(root+sep) || !existsSync(path) || !statSync(path).isFile()) {
    res.writeHead(404).end()
    return
  }
  res.setHeader('Content-Type', types[ext(path)] || 'application/octet-stream')
  res.setHeader('Content-Length', statSync(path).size)
  createReadStream(path).pipe(res)
})
const correct = `#include <bits/stdc++.h>
using namespace std;
int main(){
  int n,q;
  if(!(cin>>n>>q)) return 1;
  vector<long long> s(n+1);
  for(int i=1;i<=n;++i){ cin>>s[i]; s[i]+=s[i-1]; }
  while(q--){ int l,r; cin>>l>>r; cout<<s[r]-s[l-1]<<'\\n'; }
}
`
;(async () => {
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve))
  let browser
  try {
    browser = await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',headless:true,args:['--no-sandbox']})
    const origin = 'http://127.0.0.1:'+server.address().port
    const context = await browser.newContext({viewport:{width:360,height:850},serviceWorkers:'block'})
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    let running = false
    const transfers = []
    await context.route('**/*', async route => {
      const req = route.request()
      if (running && (req.postData() || new URL(req.url()).origin !== origin))
        transfers.push([req.method(), req.url()])
      if (new URL(req.url()).origin !== origin) return route.abort()
      return route.continue()
    })
    await page.goto(origin)
    const click = a => page.locator('[data-a="'+a+'"]:visible').first().click()
    const wait = async (t) => {
      try {
        await page.waitForFunction(text => {
          const statuses=[...document.querySelectorAll('#ideResults summary')].map(el=>el.textContent)
          return statuses.includes(text) || /加载失败|无法加载|编译未通过|本地测试结束|运行失败|超过 .*秒/.test(document.querySelector('#ideStatus')?.textContent||'')
        }, t, {timeout:250000})
        assert(await page.getByText(t,{exact:true}).count(), await page.locator('#ideLocal').textContent())
      } catch (error) {
        console.error('Failed at:', t, await page.locator('#ideLocal').textContent().catch(()=>'<unavailable>'))
        throw error
      }
    }
    await click('zone:0')
    await click('task:O1001')
    await click('openIde')
    await page.locator('#code').fill(correct)
    running = true
    await click('ideSamples')
    await wait('样例 1 · 输出一致')
    await page.locator('#ideInput').fill('2 1\n10 20\n1 2\n')
    await click('ideCustom')
    await wait('自定义测试 · 已完成')
    assert.equal((await page.locator('#ideResults pre').first().textContent()).trim(),'30')
    await page.locator('#code').fill('int main( { syntax error }')
    await click('ideCustom')
    await wait('编译失败')
    assert.match(await page.locator('#ideResults').textContent(),/error/i)
    await page.locator('#code').fill('int main(){ volatile unsigned n=0; for(;;) ++n; }')
    await click('ideCustom')
    await wait('自定义测试 · 超时')
    assert.deepEqual(transfers, [], 'IDE must not send code or input')
    assert.deepEqual(errors, [])
    console.log('Real browser C++17: sample, custom input, compile error, timeout, no external requests')
  } finally {
    try { await browser?.close() } finally { server.close() }
  }
})().catch(error => { console.error(error); process.exitCode=1 })
