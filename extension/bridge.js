// The production OAuth workbench is the only Pages route allowed to queue jobs.
const trustedOrbit=location.origin==='https://orbit-oj-auth-lab.pages.dev'&&location.pathname==='/app'||
  location.origin==='https://orbit-oj.github.io'&&['/Website/','/Website/index.html','/','/index.html'].includes(location.pathname)
window.addEventListener('message',async event=>{
  if(!trustedOrbit||event.source!==window||event.origin!==location.origin||event.data?.type!=='ORBIT_OJ_REQUEST')return
  const {nonce,job}=event.data
  if(typeof nonce!=='string'||nonce.length>80)return
  try{
    const answer=await chrome.runtime.sendMessage({type:'queue',job})
    window.postMessage({type:'ORBIT_OJ_REPLY',nonce,answer},location.origin)
  }catch(e){window.postMessage({type:'ORBIT_OJ_REPLY',nonce,answer:{ok:false,message:String(e.message)}},location.origin)}
})
