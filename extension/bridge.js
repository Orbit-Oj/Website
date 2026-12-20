// The production OAuth workbench is the only Pages route allowed to queue jobs.
const trustedOrbit=location.origin==='https://orbit-oj-auth-lab.pages.dev'&&location.pathname==='/app'||
  location.origin==='https://orbit-oj.github.io'&&['/Website/','/Website/index.html','/','/index.html'].includes(location.pathname)
// The isolated content script only accepts a queue/resume message immediately
// after a real click on the explicit confirmation control in the Orbit UI.
let approval=null
window.addEventListener('click',event=>{
  if(!trustedOrbit||!event.isTrusted)return
  const button=event.target.closest?.('button[data-orbit-assistant-confirm],button[data-orbit-assistant-resume]')
  if(!button||button.disabled)return
  approval={action:button.hasAttribute('data-orbit-assistant-confirm')?'queue':'resume',at:Date.now()}
},true)
function consumeApproval(action){
  const ok=approval?.action===action&&Date.now()-approval.at<=3500
  approval=null
  return ok
}
window.addEventListener('message',async event=>{
  if(!trustedOrbit||event.source!==window||event.origin!==location.origin||!['ORBIT_OJ_REQUEST','ORBIT_OJ_CONTROL'].includes(event.data?.type))return
  const {nonce,job,id,action}=event.data
  if(typeof nonce!=='string'||nonce.length>80)return
  try{
    const request=event.data.type==='ORBIT_OJ_REQUEST'
    if((request||action==='resume')&&!consumeApproval(request?'queue':'resume'))throw Error('请在 Orbit 本人点击确认按钮')
    const answer=await chrome.runtime.sendMessage(request?{type:'queue',job,confirmation:'workbench'}:{type:'control',id,action,...(action==='resume'?{confirmation:'workbench'}:{})})
    window.postMessage({type:'ORBIT_OJ_REPLY',nonce,answer},location.origin)
  }catch(e){window.postMessage({type:'ORBIT_OJ_REPLY',nonce,answer:{ok:false,message:String(e.message)}},location.origin)}
})
chrome.runtime.onMessage.addListener(message=>{
  if(!trustedOrbit||message?.type!=='orbitJobStatus')return
  const {id,phase,resumeAvailable}=message.status||{}
  if(typeof id!=='string'||typeof phase!=='string')return
  window.postMessage({type:'ORBIT_OJ_STATUS',id,phase,resumeAvailable:resumeAvailable===true},location.origin)
})
