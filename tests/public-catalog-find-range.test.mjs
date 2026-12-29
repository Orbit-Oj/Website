import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {inflateCatalog,makeSearch} from '../lib/catalog.mjs'
import {normalizeProblem} from '../lib/github.mjs'
import {check} from '../lib/core.mjs'
import {gzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8')
const ui=read('../app/ui.mjs'),portal=read('../app/portal.mjs'),packs=read('../app/packs.mjs')
const cut=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i+1);assert(i>=0&&j>i,a);return s.slice(i,j)}
const helpers=cut(ui,'function staticGuestDirectoryIncomplete(','// A GitHub guest')
const find=cut(portal,'function findProblem(){','function ring(')
const retryHelpers=cut(packs,'function publicCatalogRetryDelay(','function restorePublicCatalog(){')
const restore=cut(packs,'function restorePublicCatalog(){','\nconst sourceType=')
const assemble=cut(packs,'function assemble(){','\nlet publicCatalogLoad=')
const seeds=JSON.parse(read('../app/seeds.json'))
const file='catalog/acw-0.json.gz',bytes=gzipSync(JSON.stringify([{id:'ACW1',oj:'acw',title:'Synthetic A + B',level:'简单',tags:[],url:'https://www.acwing.com/problem/content/1/'}]))
const manifest={version:2,count:1,items:[],parts:[{file,count:1,sha256:createHash('sha256').update(bytes).digest('hex')}]}
const defer=()=>{let resolve;const promise=new Promise(r=>{resolve=r});return {promise,resolve}}
const model=Function('cfg','seeds','manifest','file','bytes','defer','inflateCatalog','makeSearch','normalizeProblem','check','assert',String.raw`
return (async()=>{
 const location={protocol:'https:',href:'https://catalog-model.test/'},orbitHostedFrontDoor=cfg.hosted!==false,orbitCleanMode=false
 const me=cfg.member?{}:null,page='bank'
 let sharedCatalog=null,publicCatalog=null,publicCatalogStatus='idle',taskSearch,localHeaders=[],starterCatalog=null,bankHasLocalLayers=false,bank=[],lastSnapshot,publicCatalogLoad=null
 const doc={body:{isConnected:true},documentElement:{isConnected:true}},document=doc
 doc.activeElement=doc.body
 class Field{
  constructor(){this.isConnected=true;this.attrs={};this.value='';this.dataset={};this.textContent='';this.hidden=false;this.selectionStart=0;this.selectionEnd=0;this.nodes=[];this.html=''}
  setAttribute(k,v){this.attrs[k]=v}
  focus(){doc.activeElement=this}
  contains(n){return this.nodes.includes(n)}
  querySelectorAll(){return this.nodes}
  set innerHTML(s){
   for(const n of this.nodes){n.isConnected=false;if(n===doc.activeElement)doc.activeElement=modal}
   this.nodes=[...s.matchAll(/data-a="([^"]+)"/g)].map(m=>{const n=new Field();n.dataset.a=m[1];return n})
   this.html=s
  }
  get innerHTML(){return this.html}
 }
 if(cfg.disappear)localHeaders=[{id:'ACW10',oj:'acw',title:'Synthetic prefix',level:'简单',tags:[],url:'https://www.acwing.com/problem/content/10/'}]
 let input,scope,matches,dialogTitle,closeButton
 const modal={open:false,isConnected:true,querySelector(s){return s==='input[data-public-find]'&&input&&Object.hasOwn(input.attrs,'data-public-find')?input:s==='#matches'?matches:s==='#public-search-scope'?scope:null}}
 const $=s=>({'#searchEvery':input,'#matches':matches,'#public-search-scope':scope,'#orbit-catalog-status':null,'#q':null})[s]||null
 const h=String,pill=String,drawer=()=>{},local=(k,v)=>v,readProgress=()=>{},partialPublicBank=()=>false,hasPublicStarter=()=>false,orbitCatalogProgress=()=>'',readFastPublicIndex=()=>{throw Error('not static')},paintStaticGuestCatalog=()=>{assert(!modal.open,'unexpected view repaint with modal open')},render=paintStaticGuestCatalog
 const dialog=(title,html)=>{dialogTitle=title;modal.open=true;input=new Field();scope=new Field();matches=new Field();closeButton=new Field();assert(html.includes('id="searchEvery"'))}
 const arrived=defer(),gate=defer(),requests=[]
 const fetch=async(url,opts)=>{assert.equal(opts.credentials,'omit');const name=new URL(url).pathname.split('/public-bank/')[1];requests.push(name)
   if(name==='index.json')return new Response(JSON.stringify(manifest))
   assert.equal(name,file);arrived.resolve();await gate.promise;return cfg.fail?new Response('',{status:503}):new Response(bytes)
 }
 ${helpers}
 ${find}
 ${assemble}
 ${retryHelpers}
 ${restore}
 assemble();const pending=restorePublicCatalog();await arrived.promise
 if(cfg.otherModal){modal.open=true;dialogTitle='Other local modal';closeButton=new Field();closeButton.focus()}
 else {
  findProblem();input.value=cfg.query??'ACW1';input.selectionStart=1;input.selectionEnd=3;input.oninput()
  if(cfg.focus==='row'){assert(matches.nodes.length);matches.nodes[0].focus()}
  if(cfg.focus==='close')closeButton.focus()
 }
 const before={scope:scope?.textContent,scopeHidden:scope?.hidden,html:matches?.innerHTML,input,focus:doc.activeElement}
 if(cfg.replaceModal){modal.open=true;dialogTitle='Other local modal';input.isConnected=false;input=null;scope=null;matches=null;closeButton=new Field();closeButton.focus()}
 if(cfg.close){modal.open=false;input.isConnected=false;doc.activeElement=doc.body}
 gate.resolve();const got=await pending
 return {got,status:publicCatalogStatus,before:{scope:before.scope,scopeHidden:before.scopeHidden,html:before.html},scope:scope?.textContent,scopeHidden:scope?.hidden,html:matches?.innerHTML,inputSame:input===before.input,inputValue:input?.value,selection:[input?.selectionStart,input?.selectionEnd],focus:doc.activeElement===input?'input':doc.activeElement===closeButton?'close':doc.activeElement===doc.body?'body':doc.activeElement.dataset?.a,dialogTitle,requests}
})()
`)
function run(cfg){return model(cfg,seeds,manifest,file,bytes,defer,inflateCatalog,makeSearch,normalizeProblem,check,assert)}
test('public find dialog truthfully labels loading and failed; complete index refreshes existing query and input focus',async()=>{
 const x=await run({})
 assert.match(x.before.scope,/正在加载/);assert.match(x.before.html,/已载入的题目里暂无匹配/)
 assert.equal(x.got,true);assert.equal(x.scopeHidden,true);assert.equal(x.scope,'');assert.match(x.html,/jump:ACW1/)
 assert.equal(x.inputSame,true);assert.equal(x.inputValue,'ACW1');assert.deepEqual(x.selection,[1,3]);assert.equal(x.focus,'input')
 const fail=await run({fail:true})
 assert.equal(fail.got,false);assert.match(fail.scope,/本次加载失败/);assert.match(fail.html,/已载入的题目里暂无匹配/)
 assert.equal(fail.inputSame,true);assert.equal(fail.focus,'input');assert.deepEqual(fail.requests,['index.json',file])
})
test('public find refresh preserves result or close focus and never touches another or already closed dialog',async()=>{
 const row=await run({query:'O1001',focus:'row'})
 assert.match(row.html,/jump:O1001/);assert.equal(row.focus,'jump:O1001')
 const removed=await run({focus:'row',disappear:true})
 assert.match(removed.before.html,/jump:ACW10/);assert.match(removed.html,/jump:ACW1"/);assert.doesNotMatch(removed.html,/jump:ACW10/);assert.equal(removed.focus,'input')

 const close=await run({focus:'close'});assert.equal(close.focus,'close')
 const other=await run({otherModal:true});assert.equal(other.dialogTitle,'Other local modal');assert.equal(other.focus,'close')
 const replaced=await run({replaceModal:true});assert.equal(replaced.dialogTitle,'Other local modal');assert.equal(replaced.focus,'close');assert.equal(replaced.html,undefined)
 const closed=await run({close:true});assert.equal(closed.got,true);assert.equal(closed.focus,'body');assert.equal(closed.html,closed.before.html)
})
test('non-hosted and member find keep original behavior and no static guest refresh',async()=>{
 for(const cfg of [{hosted:false},{member:true}]){
  const x=await run(cfg);assert.equal(x.before.scopeHidden,true);assert.match(x.before.html,/没有找到题目/);assert.equal(x.html,x.before.html)
 }
})
