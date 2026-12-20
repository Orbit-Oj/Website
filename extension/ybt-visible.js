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

// Authenticated history is a different workflow from the legacy visible-page
// export. Only an authenticated user-menu identity and a verified filtered page
// can be returned. No HTML, credentials, source, or foreign rows leave the tab.
const ybtOrigin='https://ybt.ssoier.cn'
const ybtUID=h=>typeof h==='string'&&/^Uid[1-9]\d{0,14}$/.test(h)
const ybtFilter=h=>typeof h==='string'&&/^[A-Za-z0-9_][A-Za-z0-9_.-]{0,31}$/.test(h)
const ybtCursor=n=>Number.isSafeInteger(n)&&n>=0&&n<=19980&&n%20===0
const ybtClean=s=>String(s??'').replace(/\s+/g,' ').trim()
function ybtURL(href,path){
  try{const u=new URL(href,ybtOrigin+'/status.php');return u.origin===ybtOrigin&&u.pathname===path&&!u.username&&!u.password&&!u.hash?u:null}catch{return null}
}
function ybtSessionIdentity(doc,handle){
  if(!ybtUID(handle))return null
  // The account link is in the site navigation, never the submissions table.
  const scopes=[...doc.querySelectorAll('header,nav,#index301,#index302')]
  const links=new Set()
  for(const scope of scopes)for(const link of scope.querySelectorAll('a[href]')){
    if(link.closest?.('tr')?.querySelector?.('td[onclick*="hide"]'))continue
    const u=ybtURL(link.getAttribute('href'),'/userinfo.php')
    if(u&&ybtUID(u.searchParams.get('name')))links.add(link)
  }
  const ids=new Set([...links].map(a=>ybtURL(a.getAttribute('href'),'/userinfo.php').searchParams.get('name')))
  if(ids.size!==1||!ids.has(handle))return null
  const aliases=new Set([...links].map(a=>ybtClean(a.textContent)).filter(a=>ybtFilter(a)&&a!==handle&&!ybtUID(a)&&!['profile','logout','login','userinfo','user','home','account','uid','exit'].includes(a.toLowerCase())))
  return {handle,filter:aliases.size===1?[...aliases][0]:handle}
}
const ybtVerdicts=new Set(['通过','未通过','编译错误','运行错误','时间超限','内存超限','输出超限','格式错误','系统错误','答案错误','等待评测','评测中','正在评测','排队中','部分正确'])
const ybtPoints=new Set(['答案正确','答案错误','时间超限','运行错误','内存超限','输出超限','格式错误','系统错误','编译错误','未通过','通过','时间限制超出','内存限制超出','等待评测','评测中','部分正确'])
function ybtTestPoints(div){
  if(!div)return undefined
  const copy=div.cloneNode(true)
  for(const b of copy.querySelectorAll('br'))b.replaceWith('\n')
  const lines=String(copy.textContent??'').split('\n').map(ybtClean).filter(Boolean)
  if(!lines.length||lines.length>100)return undefined
  const result=[],seen=new Set()
  for(const line of lines){
    const p=/^测试点\s*([1-9]\d{0,2})\s*[:：]\s*(.+?)(?:\s+(\d{1,9})\s*KB\s+(\d{1,9})\s*MS)?$/i.exec(line)
    if(!p||!ybtPoints.has(p[2])||seen.has(+p[1]))return undefined
    seen.add(+p[1]);result.push({index:+p[1],result:p[2],memoryKb:p[3]===undefined?null:+p[3],timeMs:p[4]===undefined?null:+p[4]})
  }
  return result
}
function ybtSessionPage(doc,url,handle,filter,cursor,resolveAlias=false){
  const login=ybtSessionIdentity(doc,handle)
  if(!login)return {ok:false,code:'login_required'}
  if(!ybtFilter(filter)||!ybtCursor(cursor)||!([handle,login.filter].includes(filter)))return {ok:false,code:'filter_mismatch'}
  const u=ybtURL(url,'/status.php')
  const fields={start:String(cursor),showname:filter,showpid:'',showres:'',showlang:''}
  if(!u||[...u.searchParams].length!==5||Object.entries(fields).some(([k,v])=>u.searchParams.get(k)!==v))return {ok:false,code:'filter_mismatch'}
  if(resolveAlias&&filter===handle&&login.filter!==handle)return {ok:false,code:'use_username',filter:login.filter}
  const inputs=[...doc.querySelectorAll('input[name="showname"]')]
  if(inputs.length!==1||![filter,handle].includes(inputs[0].value)){
    // Only the verified logged-in menu may supply a nickname for a one-time
    // retry; do not read any global/unfiltered status rows.
    return {ok:false,code:'filter_mismatch',filter:login.filter}
  }
  let table=null
  for(const candidate of doc.querySelectorAll('table')){
    const rs=[...candidate.rows]
    const i=rs.findIndex(row=>{
      const c=[...row.cells].map(x=>ybtClean(x.textContent))
      return c.length===7&&c[0]==='用户名'&&c[1]==='运行编号'&&c[2]==='题目号'&&c[3].startsWith('评测结果')&&c[4]==='语言'&&c[6]==='提交时间'
    })
    if(i>=0){if(table)return {ok:false,code:'page_changed'};table=rs.slice(i+1)}
  }
  if(!table||table.length>20)return {ok:false,code:'page_changed'}
  const rows=[],ids=new Set()
  for(const row of table){
    const c=row.cells
    if(c.length!==7)return {ok:false,code:'page_changed'}
    const users=[...c[0].querySelectorAll('a[href]')],prof=users.length===1&&ybtURL(users[0].getAttribute('href'),'/userinfo.php')
    if(!prof||prof.searchParams.get('name')!==handle||![handle,login.filter].includes(ybtClean(c[0].textContent)))return {ok:false,code:'filter_mismatch'}
    const rid=ybtClean(c[1].textContent),task=ybtClean(c[2].textContent),language=ybtClean(c[4].textContent),date=ybtClean(c[6].textContent)
    if(!/^[1-9]\d{0,17}$/.test(rid)||ids.has(rid)||!/^[1-9]\d{0,9}$/.test(task)||!/^[a-z0-9+.#() /_-]{1,32}$/i.test(language)||!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(date))return {ok:false,code:'page_changed'}
    ids.add(rid)
    const divs=[...c[3].querySelectorAll('div[id]')]
    if(divs.length>1||divs.length===1&&divs[0].id!==rid)return {ok:false,code:'page_changed'}
    const copy=c[3].cloneNode(true)
    for(const div of copy.querySelectorAll('div[id]'))div.remove()
    const result=/^(.+?)(?:\s*(\d{1,3})\s*分)?$/.exec(ybtClean(copy.textContent))
    if(!result||!ybtVerdicts.has(result[1].trim()))return {ok:false,code:'page_changed'}
    const verdict=result[1].trim(),score=result[2]===undefined?null:+result[2]
    if(score!==null&&(score>100||verdict==='通过'&&score!==100))return {ok:false,code:'page_changed'}
    const points=ybtTestPoints(divs[0])
    rows.push({uid:handle,rid,task,language,result:verdict,score,time:date.replace(' ','T')+'+08:00',...(points?{points}:{})})
  }
  const links=[...doc.querySelectorAll('a[href]')].filter(a=>/^下一页(?:\s*>>?|\s*»)?$/.test(ybtClean(a.textContent)))
  let next=null
  if(links.length){
    const v=links.length===1&&ybtURL(links[0].getAttribute('href'),'/status.php'),expected=cursor+20
    if(!v||!rows.length||!ybtCursor(expected)||[...v.searchParams].length!==5||v.searchParams.get('start')!==String(expected)||
      ![filter,handle].includes(v.searchParams.get('showname'))||['showpid','showres','showlang'].some(k=>v.searchParams.get(k)!==''))return {ok:false,code:'filter_mismatch'}
    next=expected
  }
  return {ok:true,rows,next}
}
if(typeof chrome!=='undefined'&&chrome.runtime?.onMessage)chrome.runtime.onMessage.addListener((message,sender,reply)=>{
  if(message?.type!=='ybtSessionPage'||sender.id!==chrome.runtime.id||window!==top||location.origin!==ybtOrigin||location.pathname!=='/status.php')return
  try{reply(ybtSessionPage(document,location.href,message.handle,message.filter,message.cursor,message.resolveAlias===true))}
  catch{reply({ok:false,code:'page_changed'})}
})
