'use strict'
// Read only the tab the user has already opened. No requests or pagination.
function ownYbtVisibleRows(doc, uid) {
  const clean=s=>s.replace(/\s+/g,' ').trim()
  const out=new Map()
  let found=false
  const shown=e=>e&&e.getClientRects().length>0&&getComputedStyle(e).visibility==='visible'
  for(const t of doc.querySelectorAll('table')) {
    if(!shown(t))continue
    const rows=Array.from(t.rows)
    const head=rows.findIndex(row=>{
      const c=Array.from(row.cells,e=>clean(e.textContent))
      return c.length>=7&&c[0]==='用户名'&&c[1]==='运行编号'&&c[2]==='题目号'&&/^评测结果/.test(c[3])&&c[4]==='语言'&&c[6]==='提交时间'
    })
    if(head<0)continue
    found=true
    for(const row of rows.slice(head+1,head+121)){
      if(out.size>=30)break
      const c=row.cells
      if(c.length!==7||!shown(row)||Array.from(c).some(e=>!shown(e))||clean(c[0].innerText)!==uid)continue
      const rid=clean(c[1].innerText),task=clean(c[2].innerText),language=clean(c[4].innerText)
      const date=clean(c[6].innerText)
      const result=/^(通过|未通过|编译错误|运行错误|时间超限|内存超限|输出超限|格式错误|系统错误|答案错误)(?:\s*(\d{1,3})\s*分)?(?=\s|测试点|$)/.exec(clean(c[3].innerText))
      if(!/^[1-9]\d{0,17}$/.test(rid)||!/^[1-9]\d{0,9}$/.test(task)||!/^[a-z0-9+.#() /_-]{1,32}$/i.test(language)||
         !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(date)||!result)continue
      const score=result[2]===undefined?null:Number(result[2])
      if(score!==null&&(score>100||result[1]==='通过'&&score!==100))continue
      out.set(rid,{rid,task,result:result[1],language,time:date.replace(' ','T')+'+08:00',score})
    }
  }
  return {found,rows:[...out.values()]}
}
if(typeof chrome!=='undefined'&&chrome.runtime?.onMessage)chrome.runtime.onMessage.addListener((message,sender,reply)=>{
  if(message?.type!=='ybtVisibleRows'||sender.id!==chrome.runtime.id)return
  const uid=message.handle,url=new URL(location.href),filter=url.searchParams.getAll('showname')
  if(window!==top||url.origin!=='https://ybt.ssoier.cn'||url.pathname!=='/status.php'||
     !/^Uid[1-9]\d{0,14}$/.test(uid)||filter.length!==1||filter[0]!==uid)return reply({ok:false})
  const result=ownYbtVisibleRows(document,uid)
  reply({ok:result.found,rows:result.rows})
})
