const assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const path=require('node:path');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
  try{
    const page=await browser.newPage();
    const script=path.resolve(__dirname,'../extension/ybt-visible.js');
    const base='https://ybt.ssoier.cn/status.php?',handle='Uid1234',alias='mazijun';
    const url=(filter,offset=0)=>base+new URLSearchParams({start:String(offset),showname:filter,showpid:'',showres:'',showlang:''});
    const nav=h=>`<header><a href="userinfo.php?name=${h}">mazijun</a><a href="logout.php">退出</a></header>`;
    const header='<tr><th>用户名</th><th>运行编号</th><th>题目号</th><th>评测结果 (以下信息点击展开)</th><th>语言</th><th>代码长度</th><th>提交时间</th></tr>';
    const row=(user=handle,rid='44144377')=>`<tr><td><a href="userinfo.php?name=${user}">${user}</a></td><td>${rid}</td><td>1001</td><td onclick="hide('${rid}')"><strong>通过 100分</strong><font><div id="${rid}" style="display:none"><strong>测试点1: <span>答案正确</span> 588KB 6MS<br>测试点2: <span>答案正确</span> 600KB 1MS<br></strong></div></font></td><td>G++14</td><td>234B</td><td>2026-12-20 13:31:35</td></tr>`;
    const fixture=(menu,filter,rows=row(),next=true)=>`${menu}<form><input name="showname" value="${filter}"></form><table>${header}${rows}</table>${next?'<a href="'+url(filter,20).replace(/&/g,'&amp;')+'">下一页&gt;&gt;</a>':''}`;
    async function check(html,filter=alias,resolveAlias=false){
      await page.goto('about:blank');await page.setContent(html);await page.addScriptTag({path:script});
      return page.evaluate(({u,handle,filter,resolveAlias})=>ybtSessionPage(document,u,handle,filter,0,resolveAlias),{u:url(filter),handle,filter,resolveAlias});
    }
    const good=await check(fixture(nav(handle),alias));assert.equal(good.ok,true);assert.equal(good.next,20);
    assert.deepEqual(good.rows[0].points,[{index:1,result:'答案正确',memoryKb:588,timeMs:6},{index:2,result:'答案正确',memoryKb:600,timeMs:1}]);
    assert.deepEqual(await check(fixture(nav(handle),handle),handle,true),{ok:false,code:'use_username',filter:alias});
    assert.equal((await check(fixture('',alias))).code,'login_required');
    assert.equal((await check(fixture(nav('Uid999'),alias))).code,'login_required');
    assert.equal((await check(fixture(nav(handle),'',row()))).code,'filter_mismatch');
    assert.equal((await check(fixture(nav(handle),alias,row()+row('Uid999','44144378')))).code,'filter_mismatch');
    assert.equal((await check(fixture(nav(handle),alias,row(),false))).next,null);
    console.log('YBT browser parser: 7 authenticated, nickname, test point, login, foreign row and end-page assertions passed');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
