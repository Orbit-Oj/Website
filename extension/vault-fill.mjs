// Executed once by chrome.scripting in the isolated top-level world of the
// user-selected official login tab. Not a site-callable message listener.
// Only fill a normal login form; never click submit, extract cookies, or solve CAPTCHA.
export function fillNativeLogin(expected,credential){
  const fail=message=>({ok:false,message})
  try{
    const u=new URL(location.href)
    if(window.top!==window||document.visibilityState!=='visible'||u.username||u.password||
      u.origin!==expected.origin||u.pathname!==expected.login)return fail('登录页面已变化，请重新打开真实原站')
    const visible=el=>el instanceof HTMLInputElement&&!el.disabled&&!el.readOnly&&el.getClientRects().length>0&&
      getComputedStyle(el).display!=='none'&&getComputedStyle(el).visibility==='visible'
    const passwords=[...document.querySelectorAll('input[type="password"]')].filter(visible)
    if(passwords.length!==1)return fail('无法唯一核对密码输入框；请在原站手动登录')
    const password=passwords[0],form=password.form
    if(!form||!form.isConnected||[...form.elements].filter(el=>el.type==='password').length!==1||form.method.toLowerCase()!=='post'||(form.target&&form.target!=='_self')||
      password.autocomplete==='new-password')return fail('不是可核对的原站登录表单')
    const destination=new URL(form.getAttribute('action')||u.href,u.href)
    const pathOK=expected.provider==='ybt'?/^\/login(?:[0-9])?\.php$/.test(destination.pathname):destination.pathname===expected.login
    if(destination.origin!==expected.origin||destination.username||destination.password||!pathOK)return fail('登录表单提交地址未通过同源校验')
    // Refuse a different form action or target on any submit button. The user
    // still chooses when to submit; no password is ever returned to Orbit.
    const validButtons=()=>[...form.elements].every(el=>{
      if(!['submit','image'].includes(el.type))return true
      const action=el.getAttribute('formaction'),target=el.getAttribute('formtarget'),method=el.getAttribute('formmethod')
      return !(action&&new URL(action,u.href).href!==destination.href||target&&target!=='_self'||method&&method.toLowerCase()!=='post')
    })
    if(!validButtons())return fail('登录按钮具有其他提交地址，请手动登录')
    const accountNames=new Set(['username','user','user_name','uname','name','userid','uid','email','login','loginname','account','handle','handleoremail','user_id','user_name_or_email'])
    const users=[...form.elements].filter(el=>visible(el)&&['text','email','tel'].includes(el.type)&&
      (el.autocomplete==='username'||accountNames.has(String(el.name).toLowerCase())))
    if(users.length!==1)return fail('无法唯一核对账号输入框，请手动登录')
    const username=users[0]
    if(password.value||username.value&&username.value!==credential.username)return fail('原站已有输入内容，助手不覆盖；请手动登录')
    const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')?.set
    if(!setter)return fail('浏览器不支持安全表单填充')
    setter.call(username,credential.username)
    // Recheck the same form after account input handlers could have modified the page.
    username.dispatchEvent(new Event('input',{bubbles:true}))
    username.dispatchEvent(new Event('change',{bubbles:true}))
    if(!form.isConnected||password.form!==form||!visible(password)||password.value||
      form.method.toLowerCase()!=='post'||(form.target&&form.target!=='_self')||!validButtons()||
      [...form.elements].filter(el=>el.type==='password').length!==1||
      new URL(form.getAttribute('action')||u.href,u.href).href!==destination.href||location.origin!==expected.origin||location.pathname!==expected.login)
      return fail('原站表单发生变化，未填充密码')
    setter.call(password,credential.password)
    password.dispatchEvent(new Event('input',{bubbles:true}))
    password.dispatchEvent(new Event('change',{bubbles:true}))
    return {ok:true,message:'凭据已填入真实原站。请核对后在原站点击登录；如有验证码，请本人完成。'}
  }catch{return fail('未能核对原站登录表单，请手动登录')}
}
