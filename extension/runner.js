(async()=>{
  const response=await chrome.runtime.sendMessage({type:'job'})
  if(!response?.ok)return
  const job=response.job,q=(s,r=document)=>r.querySelector(s)
  const challenge=()=>!!q('iframe[src*="captcha"],input[name*="captcha"],.g-recaptcha,.cf-turnstile')
  async function report(phase){try{await chrome.runtime.sendMessage({type:'progress',phase})}catch{}}
  function message(text){
    const box=document.createElement('div')
    box.textContent='Orbit OJ：'+text
    Object.assign(box.style,{position:'fixed',bottom:'12px',left:'12px',right:'12px',padding:'16px',zIndex:'2147483647',background:'#163453',color:'white',font:'16px sans-serif',borderRadius:'10px',whiteSpace:'pre-wrap'})
    document.body.append(box)
  }
  function ownHandle(){
    if(job.oj==='cf'){
      const header=q('#header .lang-chooser')||q('#header')
      if(!header||!q('a[href*="/logout"]',header))return ''
      const link=[...header.querySelectorAll('a[href^="/profile/"]')].find(a=>a.textContent.trim().toLowerCase()===job.handle.toLowerCase())
      return link?decodeURIComponent(new URL(link.href).pathname.split('/').pop()):''
    }
    if(job.oj==='at'){
      const node=q('#navbar-collapse a[href^="/users/"]')||q('nav .dropdown-menu a[href^="/users/"]')
      if(!node||!q('a[href="#"][onclick*="logout"],a[href*="/logout"],form[action^="/logout"]'))return ''
      return decodeURIComponent(new URL(node.href).pathname.split('/').pop())
    }
    // YBT identity must come from the logged-in user menu, never a problem author.
    const head=q('header')||q('#index302')||q('#index301')
    if(!head)return ''
    const links=[...head.querySelectorAll('a[href*="userinfo.php?name=Uid"]')]
    return links.length===1?new URL(links[0].href).searchParams.get('name'):''
  }
  function ended(){
    if(job.oj!=='at'||['practice','abs'].includes(job.contest))return true
    const times=[...document.querySelectorAll('.contest-duration time')].map(t=>Date.parse(t.getAttribute('datetime')||t.textContent))
    return times.length>=2&&Number.isFinite(times[1])&&times[1]<Date.now()
  }
  if(ownHandle().toLowerCase()!==job.handle.toLowerCase()){
    await report(challenge()?'verification':'login')
    message('未能确认登录账号为 '+job.handle+'。请在原站完成验证或登录本人账号，再核对提交表单。本次尚未发送代码。');return
  }
  if(!ended()){await report('manual');message('无法确认比赛已结束，只能在原站手动操作。');return}
  let source,language,problem,form,choose
  if(job.oj==='cf'){
    source=q('textarea[name="source"]');language=q('select[name="programTypeId"]');problem=q('[name="submittedProblemIndex"]')
    choose=v=>v===job.problem
  }else if(job.oj==='at'){
    source=q('textarea[name="sourceCode"]');language=q('select[name="data.LanguageId"], select[name="languageId"]');problem=q('select[name="data.TaskScreenName"]')
    choose=v=>v===job.problem
  }else {
    // Official YBT submission form is login-gated; only enter a verified same-problem form.
    if(!q('textarea[name="source"],textarea[name="code"]')){
      const open=q('a[onclick="submit()"]')
      if(open&&window.confirm('打开一本通 '+job.id+' 的原站提交表单？')){
        open.click()
        await new Promise(resolve=>setTimeout(resolve,1000))
      }
    }
    source=q('textarea[name="source"],textarea[name="code"]')
    language=q('select[name="language"]');problem=q('input[name="pid"],input[name="problem_id"]')
    choose=v=>v===job.problem
  }
  form=source?.form
  if(!form||!language||!problem||language.form!==form||problem.form!==form){
    await report(challenge()?'verification':'manual')
    message('当前没有可验证的提交表单。请使用原站“提交”按钮，代码尚未发送。');return
  }
  const action=new URL(form.getAttribute('action')||location.href,location.href)
  if(action.origin!==job.origin||form.method.toLowerCase()!=='post'){await report('manual');message('提交地址未通过检查。');return}
  if(problem.tagName==='SELECT'){
    if(![...problem.options].some(o=>choose(o.value))){await report('manual');message('找不到对应题号。');return}
    problem.value=job.problem
    problem.dispatchEvent(new Event('change',{bubbles:true}))
  }else if(problem.value!==job.problem){await report('manual');message('表单题号与请求不符。');return}
  const opt=[...language.options].find(o=>/C\+\+\s*(?:17|\(GCC[^)]*\))|G\+\+\s*17/i.test(o.textContent)&&!o.disabled)
  if(!opt){await report('manual');message('找不到可核对的 C++17 选项，请在原站手动选择。');return}
  language.value=opt.value
  language.dispatchEvent(new Event('change',{bubbles:true}))
  // Verification is never copied, read, or submitted by the assistant. If
  // present, prepare only the source and leave the site's own form to the user.
  await report('confirm')
  if(!window.confirm('Orbit OJ 本机助手\n'+job.id+' · '+job.handle+'\n'+opt.textContent+'\n确认将本次代码交给原站提交？若需验证码或不能核对提交按钮，请在原站手动完成。')){await report('cancelled');return}
  const ok=await chrome.runtime.sendMessage({type:'consume'})
  if(!ok?.ok)return
  if(ownHandle().toLowerCase()!==job.handle.toLowerCase()||!choose(problem.value)||language.value!==opt.value||!form.isConnected){
    await report('manual')
    message('原站账号或题号已变化，未填入代码。请重新核对。');return
  }
  source.value=job.code
  source.dispatchEvent(new Event('input',{bubbles:true}))
  source.dispatchEvent(new Event('change',{bubbles:true}))
  const data=new FormData(form)
  if(data.get(source.name)!==job.code||String(data.get(problem.name))!==job.problem){
    await report('manual')
    message('源代码或题号无法核对，请手动检查；助手未发送代码。');return
  }
  if(challenge()){
    await report('verification')
    message('代码已填入，请本人在原站完成验证码，再点击原站提交。助手不会读取或转发验证码。');return
  }
  // Only a single visible, same-origin submit control is eligible. Respect all
  // original submit handlers, form validation and any subsequently shown checks.
  const controls=[...form.elements].filter(e=>e.form===form&&e.type==='submit'&&!e.disabled&&e.getClientRects().length)
  const control=controls.length===1?controls[0]:null
  const target=control?.getAttribute('formtarget')||form.getAttribute('target')||'_self'
  const buttonAction=new URL(control?.getAttribute('formaction')||form.getAttribute('action')||location.href,location.href)
  const buttonMethod=(control?.getAttribute('formmethod')||form.method).toLowerCase()
  if(!control||buttonAction.origin!==job.origin||buttonAction.href!==action.href||buttonMethod!=='post'||target!=='_self'||
     control.formNoValidate||form.noValidate||!form.checkValidity()||typeof form.requestSubmit!=='function'){
    await report('manual')
    message('代码已填入，请本人核对后点击原站提交。助手没有发送代码。');return
  }
  await report('requested')
  message('正在请求原站提交一次。请以原站显示为准；如出现验证码，请直接在原站完成。助手不会自动重试。')
  form.requestSubmit(control)

})().catch(e=>console.warn('Orbit OJ 本机助手：',e.message))
