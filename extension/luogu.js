// Exports only metadata already present in an explicitly opened page. No requests or pagination.
chrome.runtime.onMessage.addListener((req,sender,send)=>{
  if(req.type!=='exportOpenLuogu')return
  ;(async()=>{
    if(location.hostname!=='www.luogu.com.cn')throw Error('请打开洛谷页面')
    const raw=document.querySelector('script#lentille-context[type="application/json"]')?.textContent
    if(!raw)throw Error('页面未包含可导出的数据')
    const context=JSON.parse(raw),d=context.data||context.currentData
    if(context.status&&context.status!==200)throw Error('请先登录原站并打开正常页面')
    const uid=String(req.uid)
    if(!/^[1-9]\d{0,14}$/.test(uid))throw Error('输入本人洛谷 UID')
    const practice=/^\/user\/(\d+)\/practice/.exec(location.pathname)
    if(practice){
      if(practice[1]!==uid||String(d.user?.uid)!==uid)throw Error('页面账号不符')
      const ids=a=>[...new Set((a||[]).map(x=>x.pid).filter(x=>/^[PB]\d+$/.test(x)))]
      return {file:'Orbit-Luogu-'+uid+'-practice.json',data:{kind:'luogu-practice',uid,passed:ids(d.passed),attempted:ids(d.submitted)}}
    }
    if(location.pathname!=='/record/list')throw Error('请打开本人提交记录列表或练习页')
    const address=new URL(location.href)
    const page=Number(address.searchParams.get('page')||1)
    if(!Number.isInteger(page)||page<1||page>15||address.searchParams.get('user')!==uid)throw Error('仅本人列表前 15 页')
    const result=d.records?.result||d.records
    if(!Array.isArray(result))throw Error('页面记录格式暂不支持，请手动导出')
    const records=[]
    for(const row of result){
      if(String(row.user?.uid??row.userId)!==uid)continue
      const task=row.problem?.pid
      if(!/^[PB]\d+$/.test(task)||!/^\d+$/.test(String(row.id)))continue
      const ms=Number(row.submitTime)*1000
      if(!Number.isFinite(ms)||ms<1e12)continue
      records.push({rid:String(row.id),task,result:Number(row.status)===12?'AC':'原站状态 '+String(row.status),language:typeof row.language==='string'?row.language:'语言编号 '+String(row.language),time:new Date(ms).toISOString(),visibility:'unknown',score:Number.isFinite(row.score)?row.score:null})
    }
    if(!records.length)throw Error('当前页面未解析到本人记录')
    return {file:'Orbit-Luogu-'+uid+'-page-'+page+'.json',data:records}
  })().then(send,e=>send({error:e.message}));return true
})
