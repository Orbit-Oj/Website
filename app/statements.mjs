// Remote statements stay inert. Only trusted KaTeX output becomes MathML. Source HTML is escaped.
function problemSubmitLink(x){
  if(x.oj==='lg'&&/^[BP]\d+$/.test(x.id))return `<a class="btn primary" href="https://www.luogu.com.cn/problem/${x.id}" target="_blank" rel="noopener noreferrer">去洛谷提交 ${ico('out',15)}</a>`
  return x.url?ext(x.url,'原站提交'):''
}
function statementLink(label,target,image=false){
  let url
  try{url=new URL(target)}catch{return h(label)}
  if(url.protocol!=='https:'||url.username||url.password||url.port)return h(label)
  const link=`<a target="_blank" rel="noopener noreferrer" href="${h(url.href)}">${h(label||'查看原图')}</a>`
  if(!image)return link
  const media=['cdn.luogu.com.cn','img.atcoder.jp','atcoder.jp','codeforces.com','espresso.codeforces.com','assets.codeforces.com','ybt.ssoier.cn']
  if(!media.includes(url.hostname))return link
  return `<a target="_blank" rel="noopener noreferrer" href="${h(url.href)}"><img class="statement-img" loading="lazy" referrerpolicy="no-referrer" alt="${h(label||'查看原图')}" src="${h(url.href)}"></a>`
}
function statementText(input){
  const s=String(input??'')
  let output='',i=0,formulae=0
  // Limit tokens and expression expansion on both imported and shared data.
  const parts=/\x60\x60\x60[^\n]*\n[\s\S]*?\x60\x60\x60|\x60[^\n\x60]+\x60|\$\$[\s\S]{1,4096}?\$\$|\$[^\n$]{1,2048}\$|!?\[[^\]\n]{0,250}\]\(https:\/\/[^\s)]{1,1900}\)|\*\*[^*\n]{1,500}\*\*/g
  for(const match of s.matchAll(parts)){
    const token=match[0]
    output+=h(s.slice(i,match.index))
    i=match.index+token.length
    if(token[0]==='$'&&formulae++<600){
      const display=token.startsWith('$$'),n=display?2:1
      try{
        const math=orbitMath.renderToString(token.slice(n,-n),{output:'mathml',displayMode:display,
          throwOnError:true,trust:false,strict:'ignore',maxExpand:450,maxSize:15,globalGroup:false})
        output+='<span class="'+(display?'display-formula':'formula')+'">'+math+'</span>'
      }catch{output+=h(token)}
    }else if(token.startsWith('\x60\x60\x60')){
      output+='<pre>'+h(token.slice(token.indexOf('\n')+1,-3))+'</pre>'
    }else if(token.startsWith('\x60'))output+='<code>'+h(token.slice(1,-1))+'</code>'
    else if(token.startsWith('**'))output+='<strong>'+h(token.slice(2,-2))+'</strong>'
    else if(token.includes('](https://')){
      const at=token.indexOf('](')
      output+=statementLink(token.slice(token.indexOf('[')+1,at),token.slice(at+2,-1),token.startsWith('!'))
    }else output+=h(token)
  }
  return output+h(s.slice(i))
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
  const field=([k,t])=>value[k]?`<h3>${t}</h3><div class="prose">${statementText(value[k])}</div>`:''
  const examples=samples.filter(Array.isArray).map(([a,b],i)=>`<h3>样例输入 ${i+1}</h3><pre>${h(a)}</pre><h3>样例输出 ${i+1}</h3><pre>${h(b)}</pre>`).join('')
  const note=pdf?'<p class="muted">下方文字由 PDF 提取，公式、图片和排版请以原卷为准。</p>':''
  return statementHeader(x,value)+note+fields.map(field).join('')+examples+field(['hint','说明与提示'])
}
