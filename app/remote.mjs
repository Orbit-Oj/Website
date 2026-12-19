async function submitRemote(){
  if(!me)return login()
  const x=itemOf(active),handle=me.links[x.oj]
  if(!handle){bindingBox(x.oj);return}
  const code=validateSource($('#code').value)
  dialog('提交到 '+platName[x.oj],`<p>${h(x.id)} · ${h(handle)} · C++17</p><p>仅提交本次练习。在你已登录的原站浏览器中确认。启动后归档本次代码供受邀成员查阅，结果以原站为准。</p><small>需要桌面 Chrome/Edge 安装 Orbit 本机助手。</small><div class="actions">${ext('https://github.com/Orbit-Oj/Website/tree/main/extension','获取提交助手')}</div><label class="flex"><input type="checkbox" name="practice" required> 这是已结束的比赛题或普通练习题。</label>`,async d=>{
    check(d.get('practice')==='on','请确认用于练习')
    const nonce=uuid()
    const result=await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{window.removeEventListener('message',on);reject(Error('未收到本机助手响应。请确认已安装，或在原站提交。'))},20000)
      function on(e){if(e.source!==window||e.origin!==location.origin||e.data?.type!=='ORBIT_OJ_REPLY'||e.data.nonce!==nonce)return;clearTimeout(timer);window.removeEventListener('message',on);resolve(e.data.answer)}
      window.addEventListener('message',on)
      window.postMessage({type:'ORBIT_OJ_REQUEST',nonce,job:{oj:x.oj,id:x.id,url:x.url,handle,code}},location.origin)
    })
    check(result?.ok,result?.message||'本机助手暂时不可用')
    toast(result.message)
    await sendRequest('Submissions',request('record',{task:x.id,code,language:'C++17'}))
  },'确认发送')
}
function ownHistory(oj){
  check(me&&['lg','ybt'].includes(oj)&&me.links[oj])
  const handle=me.links[oj]
  dialog('导入本人历史 · '+platName[oj],`<p>当前绑定 ${h(handle)}。仅接受本人获准使用的成绩记录，最多 500 条。原站未公开的代码保持未公开。</p><div class="actions">${ext(oj==='lg'?'https://www.luogu.com.cn/record/list?user='+handle:'https://ybt.ssoier.cn/status.php?showname='+handle,'打开本人原站记录')}${oj==='lg'?ext('https://www.luogu.com.cn/user/'+handle+'/practice','已做题目'):''}</div><label>记录 JSON<input type="file" name="file" accept=".json" required></label><small>本人导出的记录数据。洛谷限制自动抓取提交记录。</small>`,async d=>{
    const f=d.get('file');check(f?.size&&f.size<42000,'文件过大或为空')
    const rows=JSON.parse(await f.text())
    if(oj==='lg'&&rows?.kind==='luogu-practice'){
      check(String(rows.uid)===handle,'练习列表账号与绑定不符')
      return sendRequest('Submissions',request('practiceList',{oj,passed:rows.passed,attempted:rows.attempted}))
    }
    check(Array.isArray(rows)&&rows.length>0&&rows.length<=500)
    rows.forEach(r=>normalize(oj,handle,r))
    await sendRequest('Submissions',request('ownImport',{oj,rows}))
  },'导入本人记录')
}
