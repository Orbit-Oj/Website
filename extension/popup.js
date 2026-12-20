const $=id=>document.getElementById(id)
const providerNames={cf:'Codeforces',at:'AtCoder',ybt:'信息学奥赛一本通'}
let model={exists:false,unlocked:false,entries:[]},busy=false
const say=message=>{$('vault-status').textContent=message}
const call=(action,params={})=>chrome.runtime.sendMessage({type:'vault',action,...params})
function render(status){
  if(!status?.ok||typeof status.exists!=='boolean')return
  model=status
  $('vault-state').textContent=!status.exists?'尚未创建':status.unlocked?'已解锁':'已锁定'
  $('setup').hidden=status.exists
  $('unlock').hidden=!status.exists||status.unlocked
  $('unlocked').hidden=!status.unlocked
  $('reset').hidden=!status.exists
  if(!status.unlocked){$('username').value='';$('password').value=''}
  const container=$('entries');container.replaceChildren()
  if(status.unlocked&&!status.entries.length){
    const p=document.createElement('p');p.className='muted';p.textContent='尚未保存账号。';container.append(p)
  }
  for(const entry of status.entries){
    const box=document.createElement('div');box.className='entry'
    const name=document.createElement('strong');name.textContent=providerNames[entry.provider]||'原站'
    const account=document.createElement('p');account.className='account';account.textContent=entry.username
    const row=document.createElement('div');row.className='row'
    const fill=document.createElement('button');fill.type='button';fill.className='small';fill.textContent='在当前原站填充'
    fill.onclick=()=>perform('fill',{provider:entry.provider})
    const remove=document.createElement('button');remove.type='button';remove.className='small danger';remove.textContent='删除'
    remove.onclick=()=>{if(confirm('永久删除此平台的本机凭据？'))void perform('delete',{provider:entry.provider},'已删除本机凭据。')}
    row.append(fill,remove);box.append(name,account,row);container.append(box)
  }
}
function setBusy(value){
  busy=value
  for(const button of document.querySelectorAll('section:first-of-type button'))button.disabled=value
}
async function perform(action,params={},success=''){
  if(busy)return
  setBusy(true)
  try{
    const response=await call(action,params)
    if(response?.ok){
      render(response)
      say(response.message||success)
    }else{
      say(response?.message||'操作失败，请重试。')
      const status=await call('status')
      render(status)
    }
  }catch{say('无法连接本机保险库，请重新打开扩展。')}
  finally{setBusy(false)}
}
$('setup').onsubmit=e=>{
  e.preventDefault()
  if(busy)return
  const passphrase=$('new-pass').value,confirmation=$('new-confirm').value
  $('new-pass').value='';$('new-confirm').value=''
  if(passphrase!==confirmation){say('两次解锁口令不同，请重新输入。');return}
  void perform('create',{passphrase},'保险库已创建。')
}
$('unlock').onsubmit=e=>{
  e.preventDefault()
  if(busy)return
  const passphrase=$('unlock-pass').value;$('unlock-pass').value=''
  void perform('unlock',{passphrase},'保险库已解锁。')
}
$('editor').onsubmit=e=>{
  e.preventDefault()
  if(busy)return
  const provider=$('provider').value,username=$('username').value,password=$('password').value
  $('password').value=''
  if(model.entries.some(x=>x.provider===provider)&&!confirm('此平台已有保存的账号，确定替换它？'))return
  $('username').value=''
  void perform('save',{entry:{provider,username,password}},'凭据已在本机加密保存。')
}
$('lock').onclick=()=>perform('lock',{},'已锁定。')
$('reset').onclick=()=>{
  if(prompt('此操作不可恢复。输入「删除本机保险库」确认。')==='删除本机保险库')
    void perform('reset',{confirmation:'erase-local-vault'},'已永久删除本机保险库。')
}
void perform('status')
document.querySelector('#export').onclick=async()=>{
  const status=document.querySelector('#status')
  try{
    const [tab]=await chrome.tabs.query({active:true,currentWindow:true})
    const uid=document.querySelector('#uid').value.trim()
    const result=await chrome.tabs.sendMessage(tab.id,{type:'exportOpenLuogu',uid})
    if(!result||result.error)throw Error(result?.error||'当前页面无法读取')
    const href=URL.createObjectURL(new Blob([JSON.stringify(result.data,null,2)],{type:'application/json'}))
    const a=document.createElement('a');a.href=href;a.download=result.file;a.click();setTimeout(()=>URL.revokeObjectURL(href),3000)
    status.textContent='导出了当前页。回 Orbit 的绑定管理导入文件。'
  }catch(e){status.textContent=e.message}
}
