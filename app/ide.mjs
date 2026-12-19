let ideState=null,ideSequence=0
function ideSamples(value){
  const list=Array.isArray(value?.samples)?value.samples:value?.sample!=null?[[value.sample,value.answer]]:[]
  return list.filter(row=>Array.isArray(row)&&row[0]!=null&&row[1]!=null).map(([input,expected])=>({input:String(input),expected:String(expected)}))
}
function ideSetSamples(el,value){
  if(!el.isConnected||page!=='task'||!ideState||ideState.task!==active)return
  ideState.samples=ideSamples(value)
  ideRefresh()
}
function ideMarkup(task,value){
  if(ideState?.task!==task){
    ideStop()
    ideState={task,samples:ideSamples(value),input:'',status:'',results:[]}
  }
  return `<section id="ideLocal" class="ide-local stack" aria-label="本地测试">
    <div class="bar wrap"><h3>本地测试</h3><span class="sub">C++17 · 仅在此设备运行，不上传代码或输入</span></div>
    <label>自定义输入<textarea class="mono" id="ideInput" maxlength="65536" rows="4" spellcheck="false">${h(ideState.input)}</textarea></label>
    <div class="actions">${btn('ideSamples','运行样例','code','tint')}${btn('ideCustom','运行自定义输入','code','primary')}${btn('ideStop','停止')}</div>
    <p class="sub" id="ideStatus" role="status" aria-live="polite"></p><div id="ideResults" class="stack"></div>
  </section>`
}
function ideBind(){
  const input=$('#ideInput')
  if(!input)return
  input.oninput=()=>{if(ideState?.task===active)ideState.input=input.value}
  ideRefresh()
}
function ideRefresh(){
  const host=$('#ideLocal'),s=ideState
  if(!host||page!=='task'||s?.task!==active)return
  const query=x=>host.querySelector('[data-a="'+x+'"]')
  const official=query('ideSamples')
  official.disabled=!!s.worker||!s.samples.length
  official.textContent=s.samples.length?'运行样例（'+s.samples.length+'）':'暂无可运行样例'
  query('ideCustom').disabled=!!s.worker
  query('ideStop').disabled=!s.worker
  $('#ideStatus').textContent=s.status
  const output=$('#ideResults')
  output.replaceChildren()
  for(const row of s.results||[]){
    const card=document.createElement('details'),title=document.createElement('summary')
    card.open=true;title.textContent=row.label;card.append(title)
    for(const [label,value] of row.fields){
      const heading=document.createElement('h4'),pre=document.createElement('pre')
      heading.textContent=label;pre.textContent=value===''?'（空）':String(value)
      card.append(heading,pre)
    }
    output.append(card)
  }
}
function ideStop(message){
  const s=ideState
  if(!s?.worker)return
  clearTimeout(s.timer)
  s.observer?.disconnect()
  s.worker.terminate();s.worker=null
  if(message)s.status=message
  ideRefresh()
}
function ideCompare(actual,expected){
  const lines=s=>String(s).replace(/\r\n?/g,'\n').trimEnd().split('\n').map(line=>line.trimEnd())
  const a=lines(actual),b=lines(expected)
  for(let i=0;i<Math.max(a.length,b.length);i++)if(a[i]!==b[i])
    return '第 '+(i+1)+' 行不同\n预期：'+(b[i]??'（无）')+'\n实际：'+(a[i]??'（无）')
  return ''
}
function ideRun(kind){
  const s=ideState,code=$('#code')
  if(!s||!code||s.worker)return
  const cases=kind==='ideSamples'?s.samples:[{input:s.input}]
  if(!cases.length)return
  if(!/^https?:$/.test(location.protocol)){
    s.results=[];s.status='请在网站地址打开本页。本地编译器无法从 file:// 直接加载。';ideRefresh();return
  }
  if(new Blob([code.value]).size>256*1024||cases.length>16||cases.some(x=>new Blob([x.input]).size>64*1024)){
    s.results=[];s.status='代码或样例过大：代码最多 256 KB，每个输入最多 64 KB，最多同时运行 16 组。';ideRefresh();return
  }
  s.results=[];s.status='正在初始化本机编译器，首次可能需要下载工具文件…'
  const id=++ideSequence
  let worker
  try{
    worker=new Worker(new URL('./ide-runner.js',document.baseURI),{type:'module'})
    s.worker=worker
    s.timer=setTimeout(()=>{if(s.worker===worker)ideStop('运行超时，已停止。')},250000)
    s.observer=new MutationObserver(()=>{if(s.worker===worker&&(page!=='task'||active!==s.task))ideStop()})
    s.observer.observe($('#view'),{childList:true})
    worker.onerror=()=>{if(s.worker===worker)ideStop('本机编译器加载失败，请检查站点工具文件及浏览器支持。')}
    worker.onmessage=event=>{
      const m=event.data
      if(s.worker!==worker||m?.id!==id)return
      if(m.type==='progress'){s.status=String(m.message||'正在本机运行…');ideRefresh();return}
      if(m.type==='error'){ideStop(String(m.message||'本机运行失败。'));return}
      if(m.type!=='result')return
      if(m.compile?.stderr||m.compile?.stdout||m.compile?.exitCode)
        s.results.push({label:m.compile.exitCode?'编译失败':'编译信息',fields:[['诊断',m.compile.stderr||m.compile.stdout||'']]})
      for(const [i,row] of (m.results||[]).entries()){
        const expected=cases[i]?.expected
        const diff=expected==null?'':ideCompare(row.stdout??'',expected)
        const outcome=row.timedOut?'超时':row.exitCode!==0?'运行错误':diff?'输出不同':expected==null?'已完成':'输出一致'
        s.results.push({label:(expected==null?'自定义测试':'样例 '+(i+1))+' · '+outcome,
          fields:[['实际输出',row.stdout??''],...(row.stderr?[['标准错误',row.stderr]]:[]),...(diff?[['预期输出',expected],['首处差异',diff]]:[])]})
      }
      ideStop(m.compile?.exitCode?'编译未通过。':'本地测试结束，未提交原站。')
    }
    worker.postMessage({id,source:code.value,cases})
  }catch{ideStop('无法启动本机编译器。');s.status='无法启动本机编译器。'}
  ideRefresh()
}
