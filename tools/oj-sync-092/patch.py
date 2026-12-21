"""Apply to a complete Pages dist directory. Creates a new directory, never deploys."""
import base64, hashlib, re, shutil, subprocess, sys, tempfile
from pathlib import Path
from zipfile import ZipFile
def require(condition,why):
    if not condition: raise SystemExit(why)
def sha(b): return hashlib.sha256(b).hexdigest()
def scripts(html):return re.findall(r'<script[^>]*>(.*?)</script>',html,re.S)
def pin(js):return "'sha256-"+base64.b64encode(hashlib.sha256(js.encode()).digest()).decode()+"'"
require(len(sys.argv)==4,'python3 patch.py CURRENT_DIST Orbit-OJ-Helper-0.9.2.zip NEW_DIST')
src,helper,out=[Path(x).resolve() for x in sys.argv[1:]]
require(src.is_dir() and not out.exists() and src not in out.parents,'Use a new sibling directory for output')
require(not any(p.is_symlink() for p in src.rglob('*')),'Input contains symlinks')
require(sha(helper.read_bytes())=='5e91bf6789c87f7de402307d8e76d0daefbfe409aaf4ec2d6c1b767699b3f04e','Expected official Orbit OJ Helper 0.9.2 ZIP')
with ZipFile(helper) as z:require(z.testzip() is None,'Corrupt ZIP')
worker=(src/'_worker.js').read_bytes()
require(all(x in worker for x in [b'/api/oj/ybt-results',b'/api/oj/atcoder-results',b'/orbit-oj-helper.zip',b'pageFingerprint']), 'Worker API changed')
html=(src/'preview.html').read_bytes().decode()
initial=html
sw=(src/'app-cache-sw.js').read_text()
privacy=(src/'helper-edge-privacy.html').read_text()
require(sha(html.encode()) in sw,'Shell and cache digests disagree')
def rep(a,b,n=1):
    global html
    require(html.count(a)==n,'Incompatible site, inspect '+a[:75])
    html=html.replace(a,b)
rep('<head>','<head>\n<meta name="orbit-result-retry" content="1">')
rep("const helperDownloadPath=", "const helperLatestVersion='0.9.2'\nconst helperDownloadPath=")
rep("ybtVisible:Array.isArray(info.capabilities)", "history:Array.isArray(info.capabilities)&&info.capabilities.includes('ybtHistory'),ybtVisible:Array.isArray(info.capabilities)")
rep("    dialog(title,`<p role=\"status\">已连接 Orbit OJ Helper ${h(version)}，无需额外配置。</p><p>目前支持读取你已打开的一本通成绩页。自动同步不开放，不影响手动读取。</p>`)", """    const current=copies[0].history&&helperAtLeast(version,helperLatestVersion)
    dialog(title,`<p role="status">已连接 Orbit OJ Helper ${h(version)}，无需额外配置。</p>${current?'<p>可通过扩展图标或同步窗口自动翻页，每页间隔至少 6.5 秒。</p>':'<p>手动读取仍可用。更新至 0.9.2 后可自动翻页。</p><a class="btn primary" href="/orbit-oj-helper.zip" download="Orbit-OJ-Helper-0.9.2.zip">下载 0.9.2</a>'}`)""")
rep('目前支持手动读取已打开的一本通成绩页；自动同步不开放。','0.9.2 支持自动翻页。安装后可在扩展图标中选择仅本机读取或上云。')
rep('请先安装 Orbit OJ Helper 0.8.4 兼容版，再重新检测。','请安装 Orbit OJ Helper 0.9.2 只读版并刷新网页。')
rep("ext(ybtRecords(uid),'原站提交记录')","(ybtUsername(local('ybt.username.'+uid))?ext(ybtRecords(ybtUsername(local('ybt.username.'+uid))),'原站提交记录'):'')")
rep('可用 Orbit OJ Helper 读取已打开的本人记录并保存到云端，不会自动翻页。','使用 Orbit OJ Helper 0.9.2 可自动翻页，旧版可手动读取。')
rep('助手最多读取 3 个已打开的页，不会替你翻页。','手动模式最多读取 3 个已打开的页。自动翻页可从 0.9.2 的扩展图标启动。')
rep('不会自动翻页。不会访问已登录的私有个人中心。','不会访问私有个人中心。')
rep("""      normalize('ybt',handle,row)
      if(!Object.hasOwn(records.records,'ybt-'+who+'-'+rid)&&!Object.hasOwn(records.records,'ybt-'+rid))found.set(rid,{...row,uid:handle})""","""      const latest=normalize('ybt',handle,row), prior=records.records['ybt-'+who+'-'+rid]
      if(prior?.correctedBy||(!prior&&Object.hasOwn(records.records,'ybt-'+rid)))continue
      if(!prior||prior.result!==latest.result||prior.score!==latest.score)found.set(rid,{...row,uid:handle})""")
rep("      if(persisted.has(key)||Object.hasOwn(records.records,key))continue","""      const old=persisted.get(key)
      if(old&&old.result===v.result&&old.score===v.score||Object.hasOwn(records.records,key))continue""")
rep("  if(added&&!save(storage,kept))", "  if(candidates.size&&!save(storage,kept))")
rep("      error.status=response.status\n      if(path==='/api/oj/ybt-results'", """      error.status=response.status
      if(response.status===429)error.waitSeconds=Number(response.headers?.get?.('Retry-After'))||30
      if(path==='/api/oj/ybt-results'""")
for oj,key,active,attempt,delay in [('Cf','cfResultKey','activeCfResult','p',20),('At','atResultKey','activeAtResult','pending',8)]:
    rep(f"  if(auto&&({attempt}.auto||Date.now()/1000-{attempt}.since<{delay}))return",f"  if(auto&&!returnReady({attempt},{delay}))return")
    rep(f"  if(auto)save({key},{{...{attempt},auto:true}})",f"  beginReturn({key},{attempt},auto)")
    rep(f"if(current()&&!auto)toast(error.status===429?" if oj=='Cf' else "if(current()&&!auto)toast(error.status===502?",
        f"if(current())returnFailure({key},{attempt},error)\n    if(current()&&!auto)toast(error.status==="+('429?' if oj=='Cf' else '502?'))
    rep('}finally{'+oj.lower()+'ResultRun=false}', '}finally{'+oj.lower()+'ResultRun=false;if(current())maybeSyncReturnedAtCoder()}')
    rep(f'{active}()?.since==={attempt}.since',f'sameReturn({active}(),{attempt})')
start=html.index('function syncReturnedOriginalResult(){')
end=html.index("window.addEventListener('focus',maybeSyncReturnedAtCoder)",start)
require(html[start:end].count('function ')==2,'Inspect changed return handler')
html=html[:start]+"""let returnTimer,returnAfter=0,returnSession=null
const returnPaused=new Set()
function returnScope(){
  if(returnSession!==session){returnAfter=0;returnSession=session;returnPaused.clear()}
}
function attemptTag(p){return JSON.stringify([p.handle,p.task,p.since])}
function sameReturn(a,b){return !!a&&a.since===b.since&&a.task===b.task&&a.handle===b.handle&&a.contest===b.contest}
function returnDue(p,delay){
  returnScope()
  if(!p||returnPaused.has(attemptTag(p))||p.assistant===true||p.auto===true||(p.checks||0)>=3)return Infinity
  return Math.max(p.since*1000+delay*1000,p.checkAfter||0,returnAfter)
}
function returnReady(p,delay){return returnDue(p,delay)<=Date.now()}
function beginReturn(key,p,auto){
  returnScope()
  returnAfter=Date.now()+22000
  if(!auto)return
  const checks=(p.checks||0)+1
  if(!save(key,{...p,checks,checkAfter:Date.now()+(checks===1?32000:60000),auto:checks>=3}))returnPaused.add(attemptTag(p))
}
function returnFailure(key,p,error){
  const stored=local(key)
  if(!sameReturn(stored,p))return
  if(error.status===429)returnAfter=Math.max(returnAfter,Date.now()+1000*Math.min(86400,Math.max(30,error.waitSeconds||30)))
  if([400,401,403,404,409,422].includes(error.status))save(key,{...stored,auto:true})
}
function maybeSyncReturnedAtCoder(){
  clearTimeout(returnTimer)
  if(document.visibilityState!=='visible'||!me||atResultRun||cfResultRun)return
  const at=atResultReady()?returnDue(activeAtResult(),8):Infinity
  const cf=cfResultReady()?returnDue(activeCfResult(),20):Infinity
  const wait=Math.min(at,cf)-Date.now()
  if(!Number.isFinite(wait))return
  if(wait>0){returnTimer=setTimeout(maybeSyncReturnedAtCoder,Math.min(wait,86400000));return}
  if(at<=cf)void syncAtResult(true)
  else void syncCfResult(true)
}
window.addEventListener('pagehide',()=>clearTimeout(returnTimer))
"""+html[end:]
stamp=sha(html.encode()+worker)[:12]
version=re.search(r'const orbitWebVersion=\{[^\n]*?"build":"([0-9a-f]{12})"',html)
require(version,'Version format changed')
rep(version[1],stamp,2)
require(len(scripts(initial))==len(scripts(html)),'Script count changed')
for before,after in zip(scripts(initial),scripts(html)):
    if before!=after:rep(pin(before),pin(after))
require(all(pin(js) in html for js in scripts(html) if js.strip()),'CSP not updated')
subprocess.run(['node','--input-type=module','--check'],input=max(scripts(html),key=len).encode(),check=True)
sw=sw.replace(sha(initial.encode()),sha(html.encode()))
require('<h2>读取范围</h2>' in privacy and '<h2>停用和联系</h2>' in privacy,'Inspect privacy notice')
privacy=privacy[:privacy.index('<h2>读取范围</h2>')]+"""<h2>读取范围</h2>
<p>0.9.2 支持手动读取和按需自动翻页。助手会在本机核对已登录的一本通身份和绑定 UID，临时保存会话和翻页位置。不会读取密码、验证码、Cookie 或源码。点击上云后会提交 UID、运行编号、题号、时间、判定、分数和语言，站内成员可见。测试点只在本地，可导出 JSON。已解决题目导入只更新本机完成标记。</p>
<p>从 Orbit OJ 前往 Codeforces 或 AtCoder 提交后，本站会通过已绑定账号查询公开判定，最多自动查询三次。</p>
"""+privacy[privacy.index('<h2>停用和联系</h2>'):]
privacy=privacy.replace('；涉及账号和隐私时请选择私密工单','。请勿在工单中附带敏感信息')
with tempfile.TemporaryDirectory(dir=out.parent) as temp:
    d=Path(temp)/'dist'
    shutil.copytree(src,d)
    for name,value in [('preview.html',html),('app-cache-sw.js',sw),('helper-edge-privacy.html',privacy)]:
        (d/name).write_bytes(value.encode())
    shutil.copyfile(helper,d/'orbit-oj-helper.zip')
    require((d/'_worker.js').read_bytes()==worker,'Worker mismatch')
    d.rename(out)
print('Prepared',stamp,'in',out,'without deployment. Worker SHA-256',sha(worker))
