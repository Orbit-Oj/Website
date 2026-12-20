const networkPrefKey='orbit.network-choice.v1'
let orbitNetworkDecision=null
function networkPref(){
  try{return localStorage.getItem(networkPrefKey)}catch{return null}
}
export function orbitNetworkLite(){return (orbitNetworkDecision??networkPref())==='lite'}
export function setOrbitNetworkLite(enabled){
  orbitNetworkDecision=enabled?'lite':'normal'
  try{localStorage.setItem(networkPrefKey,orbitNetworkDecision)}catch{}
}
function knownOrbitDevice(){
  try{return [...Object.keys(localStorage)].some(k=>k.startsWith('orbit.oauth.live.1.')||k==='orbit.device.oauth.live.mail.v1')}catch{return false}
}
export async function offerOrbitNetworkMode({canPrompt=()=>true}={}){
  if(networkPref()||orbitNetworkDecision||location.search.includes('login_error=')||!canPrompt())return
  if(knownOrbitDevice()){setOrbitNetworkLite(false);return}
  try{
    if(globalThis.caches&&await caches.match(location.origin+'/public-index.bin',{cacheName:'orbit-public-index-v1'})){setOrbitNetworkLite(false);return}
  }catch{}
  if(!canPrompt()||networkPref())return
  let hint
  try{
    const response=await fetch('/api/network-hint',{credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(1800)})
    if(!response.ok)return
    hint=await response.json()
  }catch{return}
  if(hint?.offer!==true){setOrbitNetworkLite(false);return}
  if(!canPrompt()||networkPref()||document.querySelector('dialog[open]'))return
  const panel=document.createElement('dialog')
  panel.className='network-offer'
  panel.setAttribute('aria-labelledby','network-offer-title')
  panel.innerHTML='<h2 id="network-offer-title">要开启网络加速吗？</h2><p>国内网络连接较慢时，可先加载常用题目，完整题库在需要时再下载。公开 GitHub 头像走本站缓存；GitHub 登录仍走官方页面。</p><div class="network-actions"><button type="button" data-network="normal" autofocus>暂不开启</button><button type="button" data-network="lite">开启加速</button></div>'
  document.body.append(panel)
  if(typeof panel.showModal!=='function'){panel.remove();return}
  await new Promise(resolve=>{
    function finish(lite){
      setOrbitNetworkLite(lite)
      panel.remove()
      resolve()
    }
    panel.addEventListener('click',event=>{
      const btn=event.target.closest('button[data-network]')
      if(btn)finish(btn.dataset.network==='lite')
    })
    panel.addEventListener('cancel',event=>{event.preventDefault();finish(false)},{once:true})
    try{panel.showModal()}catch{panel.remove();resolve()}
  })
}
