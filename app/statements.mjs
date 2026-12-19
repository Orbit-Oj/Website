// Remote statements stay inert. Only trusted KaTeX output becomes MathML. Source HTML is escaped.
function problemSubmitLink(x){
  if(x.oj==='lg'&&/^[BP]\d+$/.test(x.id))return `<a class="btn primary" href="https://www.luogu.com.cn/problem/${x.id}" target="_blank" rel="noopener noreferrer">去洛谷提交 ${ico('out',15)}</a>`
  return x.url?ext(x.url,'原站提交'):''
}
const statementMedia=new Set(['cdn.luogu.com.cn','img.atcoder.jp','atcoder.jp','codeforces.com','espresso.codeforces.com','assets.codeforces.com','ybt.ssoier.cn'])
function statementURL(target,base){
  try{
    const url=new URL(target,base)
    if(url.protocol==='https:'&&!url.username&&!url.password&&!url.port)return url
  }catch{}
}
const statementEscaped=(s,idx)=>{
  let n=0
  while(idx>0&&s[--idx]==='\\')n++
  return n%2===1
}
function statementMathInline(state,silent){
  const s=state.src,start=state.pos
  let open,close,display=false
  if(s[start]==='$'){
    open=s.startsWith('$$$',start)?'$$$':s.startsWith('$$',start)?'$$':'$'
    close=open;display=open==='$$'
  }else if(s.startsWith('\\(',start)||s.startsWith('\\[',start)){
    open=s.slice(start,start+2);display=open==='\\[';close=display?'\\]':'\\)'
  }else return false
  const bodyStart=start+open.length
  if(open==='$'&&/\s/.test(s[bodyStart]||' '))return false
  const limit=Math.min(state.posMax,bodyStart+(display?4096:2048)+close.length)
  for(let i=bodyStart;i<limit;i++){
    if(s[i]==='\n')break
    if(!s.startsWith(close,i)||i+close.length>limit||statementEscaped(s,i))continue
    if(close[0]==='$'&&(s[i-1]==='$'||s[i+close.length]==='$'))continue
    if(i===bodyStart||open==='$'&&(/\s/.test(s[i-1])||/[0-9]/.test(s[i+1]||'')))return false
    if(!silent){
      const token=state.push(display?'orbit_math_display':'orbit_math_inline','',0)
      token.content=s.slice(bodyStart,i);token.markup=open
    }
    state.pos=i+close.length
    return true
  }
  return false
}
function statementMathBlock(state,startLine,endLine,silent){
  if(state.sCount[startLine]-state.blkIndent>=4)return false
  const line=i=>state.src.slice(state.bMarks[i]+state.tShift[i],state.eMarks[i])
  const first=line(startLine), open=first.startsWith('$$')&&!first.startsWith('$$$')?'$$':first.startsWith('\\[')?'\\[':''
  if(!open)return false
  const close=open==='$$'?'$$':'\\]'
  const rest=first.slice(open.length), trimmed=rest.trimEnd()
  let content='',next=startLine+1
  if(trimmed.endsWith(close)&&trimmed.length>close.length&&!statementEscaped(trimmed,trimmed.length-close.length)){
    content=trimmed.slice(0,-close.length)
  }else{
    // Do not swallow paragraphs on malformed/unterminated delimiters.
    if(rest.includes(close))return false
    content=rest
    let ended=false
    for(;next<endLine&&next-startLine<=80&&content.length<=4096;next++){
      const part=line(next).trimEnd()
      if(part.endsWith(close)&&!statementEscaped(part,part.length-close.length)){
        content+='\n'+part.slice(0,-close.length);next++;ended=true;break
      }
      content+='\n'+part
    }
    if(!ended)return false
  }
  if(!content.trim()||content.length>4096)return false
  if(silent)return true
  const token=state.push('orbit_math_block','',0)
  token.block=true;token.map=[startLine,next];token.content=content;token.markup=open
  state.line=next
  return true
}
function statementMathMarkup(token,env,display){
  const open=token.markup, close=open==='\\['?'\\]':open==='\\('?'\\)':open
  if(++env.formulae<=600){
    try{
      const math=orbitMath.renderToString(token.content,{output:'mathml',displayMode:display,
        throwOnError:true,trust:false,strict:'ignore',maxExpand:450,maxSize:15,globalGroup:false})
      return '<span class="'+(display?'display-formula':'formula')+'">'+math+'</span>'
    }catch{}
  }
  return h(open+token.content+close)
}
let statementMarkdown=null,statementRuntimePending=null
function statementEngine(){
  if(statementMarkdown)return statementMarkdown
  if(!orbitMarkdown)return null
  const md=orbitMarkdown({html:false,linkify:false,typographer:false,maxNesting:24})
  md.validateLink=target=>Boolean(statementURL(target,'https://orbit-oj.github.io/Website/'))
  md.renderer.rules.link_open=(tokens,i,options,env,self)=>{
    const token=tokens[i],url=statementURL(token.attrGet('href'),env.base)
    if(!url)return '<a>'
    token.attrSet('href',url.href)
    token.attrSet('target','_blank')
    token.attrSet('rel','noopener noreferrer')
    return self.renderToken(tokens,i,options)
  }
  md.renderer.rules.image=(tokens,i,options,env,self)=>{
    const token=tokens[i],url=statementURL(token.attrGet('src'),env.base)
    const alt=self.renderInlineAsText(token.children??[],options,env)||'查看原图'
    const title=token.attrGet('title')
    if(!url)return h(alt)
    const href=h(url.href)
    const img=statementMedia.has(url.hostname)?'<img class="statement-img" loading="lazy" referrerpolicy="no-referrer" alt="'+h(alt)+'" src="'+href+'"'+(title?' title="'+h(title)+'"':'')+'>':h(alt)
    return '<a target="_blank" rel="noopener noreferrer" href="'+href+'">'+img+'</a>'
  }
  md.inline.ruler.before('escape','orbit_math',statementMathInline)
  md.block.ruler.before('fence','orbit_math_block',statementMathBlock,{alt:['paragraph','reference','blockquote','list']})
  for(const type of ['orbit_math_inline','orbit_math_display','orbit_math_block']){
    md.renderer.rules[type]=(tokens,i,_options,env)=>statementMathMarkup(tokens[i],env,type!=='orbit_math_inline')
  }
  return statementMarkdown=md
}
function loadStatementRuntime(){
  if(orbitMarkdown)return Promise.resolve(true)
  if(statementRuntimePending)return statementRuntimePending
  if(!orbitStatementBundle)return Promise.resolve(false)
  const promise=new Promise(resolve=>{
    const d=orbitStatementBundle,script=document.createElement('script')
    let settled=false
    const finish=ok=>{
      if(settled)return
      settled=true
      clearTimeout(timer)
      script.remove()
      resolve(ok)
    }
    const timer=setTimeout(()=>finish(false),8000)
    script.integrity=d.integrity
    script.crossOrigin='anonymous'
    script.referrerPolicy='no-referrer'
    script.onload=()=>{
      const runtime=globalThis.__orbitStatementRuntime
      if(typeof runtime?.markdown!=='function'||typeof runtime?.math?.renderToString!=='function'){finish(false);return}
      orbitMarkdown=runtime.markdown;orbitMath=runtime.math
      delete globalThis.__orbitStatementRuntime
      finish(true)
    }
    script.onerror=()=>finish(false)
    script.src=d.path
    document.head.append(script)
  })
  statementRuntimePending=promise
  void promise.then(()=>{if(statementRuntimePending===promise)statementRuntimePending=null})
  return promise
}
function statementText(input,base){
  const engine=statementEngine()
  return engine?engine.render(String(input??''),{base:statementURL(base)?.href||'https://orbit-oj.github.io/Website/',formulae:0}):h(input)
}
function statementHeader(x,value){
  const labels={ja:'日文',en:'英文','zh-CN':'中文',ru:'俄文'}
  const source=x.url?`<a href="${h(x.url)}" target="_blank" rel="noopener noreferrer">${h(platName[x.oj])} 原题 ↗</a>`:''
  const credit=value.source==='open-r1'?' · <a href="https://huggingface.co/datasets/open-r1/codeforces" target="_blank" rel="noopener noreferrer">Open-R1</a>':''
  const language=labels[value.language]
  const info=[x.hasBody?'本机题包':'',language,value.resources].filter(Boolean).map(h).join(' · ')
  const licence=x.oj==='cf'?' · <a href="https://codeforces.com/blog/entry/967" target="_blank" rel="noopener noreferrer">使用许可</a>':''
  return source||info?`<div class="statement-meta"><div>${source}${credit}${licence}</div>${info?'<div>'+info+'</div>':''}</div>`:''
}
function renderStatement(x,value){
  const fields=[['background','题目背景'],['body','题目描述'],['input','输入格式'],['output','输出格式'],['interaction','交互说明'],['limit','数据范围']]
  const samples=Array.isArray(value.samples)?value.samples:value.sample!=null?[[value.sample,value.answer]]:[]
  const pdf=value.source==='pdf'
  const field=([k,t])=>value[k]?`<h3>${t}</h3><div class="prose${orbitMarkdown?'':' statement-plaintext'}">${statementText(value[k],x.url)}</div>`:''
  const examples=samples.filter(Array.isArray).map(([a,b],i)=>`<h3>样例输入 ${i+1}</h3><pre>${h(a)}</pre><h3>样例输出 ${i+1}</h3><pre>${h(b)}</pre>`).join('')
  const note=pdf?'<p class="muted">下方文字由 PDF 提取，公式、图片和排版请以原卷为准。</p>':''
  return statementHeader(x,value)+note+fields.map(field).join('')+examples+field(['hint','说明与提示'])
}
