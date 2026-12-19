(()=>{
  // Runs as soon as the splash arrives, before the larger workbench script.
  // Leave the active app alone: its initial render removes the splash.
  const splash=document.getElementById('orbit-splash')
  if(!splash)return
  setTimeout(()=>{
    if(!splash.isConnected)return
    const status=splash.querySelector('[role="status"]')
    if(!status)return
    status.textContent='页面文件还没加载完成，可能是连接不稳定。可以继续等待、重新打开，或先用旧站。'
    const links=document.createElement('p')
    const retry=document.createElement('a'),legacy=document.createElement('a')
    retry.href='/app?fresh=1';retry.textContent='重新打开新版'
    legacy.href='https://orbit-oj.github.io/Website/';legacy.textContent='打开旧站'
    links.append(retry,' · ',legacy)
    splash.append(links)
  },10000)
})();
