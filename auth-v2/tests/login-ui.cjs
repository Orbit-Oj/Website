const assert = require('node:assert/strict');
const {chromium} = require('playwright-core');
const {readFileSync} = require('node:fs');
const {createServer} = require('node:http');
const {join} = require('node:path');
const publicDir = join(__dirname, '../public');
const file = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/login.css', ['login.css', 'text/css; charset=utf-8']],
  ['/login.mjs', ['login.mjs', 'text/javascript; charset=utf-8']],
]);
(async () => {
  let profile = null;
  let logoutOrigin;
  let browser;
  const server = createServer((req,res)=>{
    const path = new URL(req.url,'http://localhost').pathname;
    const asset = file.get(path);
    if (asset) {
      res.writeHead(200,{'Content-Type':asset[1]});
      return res.end(readFileSync(join(publicDir,asset[0])));
    }
    if (path === '/api/me') {
      res.writeHead(profile ? 200 : 401,{'Content-Type':'application/json'});
      return res.end(JSON.stringify(profile ?? {error:'login required'}));
    }
    if (path === '/auth/logout' && req.method === 'POST') {
      logoutOrigin = req.headers.origin;
      profile = null;
      res.writeHead(204);
      return res.end();
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin = 'http://127.0.0.1:'+server.address().port;
  try {
    browser = await chromium.launch({executablePath:process.env.CHROME || '/usr/bin/google-chrome',headless:true});
    for (const width of [360,1280]) {
      profile = null;
      const page = await browser.newPage({viewport:{width,height:780}});
      await page.goto(origin+'/?login_error=not_invited');
      await page.getByText('这个 GitHub 账号不在试用名单中。请换受邀账号，或联系站长。',{exact:true}).waitFor();
      assert.equal(new URL(page.url()).search,'');
      assert.equal(await page.getByRole('link',{name:'继续使用 GitHub'}).getAttribute('href'),'/auth/start');
      assert.equal(await page.getByRole('link',{name:'返回正式站'}).getAttribute('href'),'https://orbit-oj.github.io/Website/');
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
      profile = {login:'fixture-member',role:'member'};
      await page.reload();
      await page.getByRole('heading',{name:'登录成功'}).waitFor();
      await page.getByText('@fixture-member · 普通成员').waitFor();
      await page.reload();
      await page.getByRole('heading',{name:'登录成功'}).waitFor();
      await page.getByRole('button',{name:'退出测试登录'}).click();
      await page.getByText('已退出此设备的试用登录。',{exact:true}).waitFor();
      assert.equal(logoutOrigin,origin);
      assert.equal(await page.evaluate(()=>Object.keys(localStorage).length),0);
      await page.close();
      console.log(width+'px: login prompt, membership, refresh and logout UI passed');
    }
  } finally {try {await browser?.close()} finally {server.close()}}
})().catch(err=>{console.error(err);process.exitCode=1});
