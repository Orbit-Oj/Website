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
