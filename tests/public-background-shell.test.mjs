import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import {inflateCatalog,makeSearch} from '../lib/catalog.mjs'
import {normalizeProblem} from '../lib/github.mjs'
import {check} from '../lib/core.mjs'

// This model executes only the public catalog loading and rendering functions
// against an in-memory DOM and a single synthetic shard. No browser or network.
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8')
const packs=read('../app/packs.mjs'),ui=read('../app/ui.mjs')
const section=(s,from,to)=>{
  const a=s.indexOf(from),b=s.indexOf(to,a+1)
  assert(a>=0&&b>a,from);return s.slice(a,b)
}
const publicFunctions=[
  section(packs,'function assemble(){','\nlet publicCatalogLoad='),
  section(packs,'function publicCatalogRetryDelay(','function restorePublicCatalog(){'),
  section(packs,'function restorePublicCatalog(){','\nconst sourceType='),
  ui.includes('function catalogGuestNote(){')?section(ui,'function catalogGuestNote(){','function catalog(){'):'',
  section(ui,'function problemPageNumbers(current,total){','\nlet statusLine='),
  section(ui,'function go(next,catalogResume=null){','function options(')
].join('\n')
const synthetic=(prefix,i,oj='orbit')=>({id:prefix+i,oj,title:'Example '+i,tags:['数组'],level:'入门'})
const seeds=Array.from({length:8},(_,i)=>synthetic('O',1001+i))
const extra=Array.from({length:55},(_,i)=>synthetic('P',100000+i,'lg'))
const compressed=gzipSync(JSON.stringify(extra))
const part='catalog/lg-0.json.gz'
const manifest={version:2,count:extra.length,items:[],parts:[{file:part,count:extra.length,sha256:createHash('sha256').update(compressed).digest('hex')}]}
const deferred=()=>{let resolve;const promise=new Promise(r=>{resolve=r});return {promise,resolve}}

const run=Function('scenario','seeds','inflateCatalog','makeSearch','normalizeProblem','check','manifest','compressed','part','deferred','assert',String.raw`
return (async()=>{
  // Minimal DOM: replacing a node disconnects its children and clears their focus.
  const R={}; let doc,drawerOpen=false,renderCount=0
  class Node{
    constructor(tag='DIV',attrs={}){this.tag=tag;this.attrs=attrs;this.dataset={a:attrs['data-a'],bankDiff:attrs['data-bank-diff']};this.nodes=[];this.parent=null;this.isConnected=true;this.disabled=Object.hasOwn(attrs,'disabled');this.value=attrs.value||'';this.open=false;this.textContent='';this.selectionStart=0;this.selectionEnd=0}
    add(n){n.parent=this;this.nodes.push(n);return n}
    contains(n){return !!n&&(this===n||this.nodes.some(c=>c.contains(n)))}
    disconnect(){if(doc.activeElement===this)doc.activeElement=doc.body;this.isConnected=false;this.nodes.forEach(n=>n.disconnect())}
    closest(){return null}
    querySelector(s){return this.querySelectorAll(s)[0]||null}
    querySelectorAll(s){
      const match=n=>s==='h1'&&n.tag==='H1'||s==='summary'&&n.tag==='SUMMARY'||s==='button[data-a]'&&n.tag==='BUTTON'&&n.dataset.a!==undefined||s==='button[data-bank-diff]'&&n.dataset.bankDiff!==undefined||s==='input[name="page"]'&&n.attrs.name==='page'||s==='button[type="submit"]'&&n.attrs.type==='submit'||s==='.problem-page-jump'&&n.attrs.class==='problem-page-jump'
      const all=[];function walk(n){for(const c of n.nodes){if(match(c))all.push(c);walk(c)}}walk(this);return all
    }
    getAttribute(k){return this.attrs[k]??null}
    setAttribute(k,v){this.attrs[k]=v}
    getClientRects(){return {length:1}}
    focus(){doc.activeElement=this}
    setSelectionRange(a,b){this.selectionStart=a;this.selectionEnd=b}
    set innerHTML(html){
      this.nodes.forEach(n=>n.disconnect());this.nodes=[]
      if(this!==R.rows)return
      const [table,jump]=html.split('<form class="problem-page-jump">')
      const attrs=s=>Object.fromEntries([...s.matchAll(/([\w-]+)="([^"]*)"/g)].map(m=>[m[1],m[2]]))
      for(const m of table.matchAll(/<button\b([^>]+)>/g)){const a=attrs(m[1]);if(/\bdisabled\b/.test(m[1]))a.disabled='';this.add(new Node('BUTTON',a))}
      if(jump){const form=this.add(new Node('FORM',{class:'problem-page-jump'}));form.add(new Node('INPUT',attrs(jump.match(/<input\b([^>]+)>/)[1])));form.add(new Node('BUTTON',attrs(jump.match(/<button\b([^>]+)>/)[1])));form.elements={namedItem:()=>form.nodes[0]}}
    }
    set outerHTML(_html){assert.equal(this,R.diff);const p=this.parent,i=p.nodes.indexOf(this);this.disconnect();R.diff=new Node('DETAILS');R.diff.parent=p;p.nodes[i]=R.diff;R.diff.add(new Node('SUMMARY'))}
  }
  doc={activeElement:null,body:new Node('BODY'),documentElement:new Node('HTML'),hidden:false}
  doc.body.classList={contains:s=>s==='drawer-open'&&drawerOpen};doc.activeElement=doc.body;const document=doc
  const initShell=()=>{
    R.root?.disconnect()
    R.root=new Node();R.nav=R.root.add(new Node('BUTTON'));R.header=R.root.add(new Node('BUTTON'));R.status=R.root.add(new Node())
    R.view=R.root.add(new Node());R.q=R.view.add(new Node('INPUT'));R.oj=R.view.add(new Node('SELECT'));R.tag=R.view.add(new Node('SELECT'))
    R.diff=R.view.add(new Node('DETAILS'));R.diff.add(new Node('SUMMARY'));R.total=R.view.add(new Node());R.rows=R.view.add(new Node());R.note=R.view.add(new Node())
  }
  initShell()
  const $=s=>({'#view':R.view,'#q':R.q,'#oj':R.oj,'#tag':R.tag,'#bank-difficulty':R.diff,'#total':R.total,'#rows':R.rows,'#static-public-guest-note':R.note,'#orbit-catalog-status':R.status,'.problem-page-jump':R.rows.querySelector('.problem-page-jump')})[s]||null
  let page='bank',localPage=1,thread='',taskFilter='all';const me=null,orbitCleanMode=false,orbitHostedFrontDoor=true,modal={open:false}
  const location={protocol:'https:',href:'https://catalog-model.test/'}
  // Hosted-mode Boolean models approved UI branch; URL remains .test and fetch
  // is a lexical in-memory responder, not the real fetch API.
  let sharedCatalog=null,publicCatalog=null,publicCatalogStatus='idle',taskSearch,localHeaders=[],starterCatalog=null,bankHasLocalLayers=false,bank=[],lastSnapshot,publicCatalogLoad=null
  const local=(_k,fallback)=>fallback,readProgress=()=>{},progressKeys={has:()=>false},partialPublicBank=()=>false,hasPublicStarter=()=>false,bankDifficultyKey=(o,l)=>o+':'+l,bankLevel=x=>x.level,bankDifficultyLabel=x=>x.level,problemDifficultyTone=()=>'',inSection=()=>true,finished=()=>false,acwingNumber=()=>null
  let filter={q:scenario==='search'?'Example 100001':'',zone:null,oj:'',tag:'',difficulty:'',hide:false}
  if(scenario.startsWith('jump'))localHeaders=Array.from({length:55},(_,i)=>({id:'S'+i,oj:'orbit',title:'Local example '+i,level:'入门',tags:[]}))
  const h=String,ico=()=>'',icon=(a,t)=>'<button data-a="'+a+'" aria-label="'+t+'"></button>',blank=()=>'',btn=(a,t)=>'<button data-a="'+a+'">'+t+'</button>',ext=()=>'',problemChip=()=>'',problemContestTags=()=>'',problemAlgorithmTags=()=>'',sourceType=()=>'',platName={orbit:'Orbit',lg:'Luogu'},options=()=>'',bankDifficultyFilter=()=>'',bindBankDifficulty=()=>{},orbitCatalogProgress=()=>{},readFastPublicIndex=()=>{throw Error('not static')}
  const arrived=deferred(),gate=deferred(),requests=[]
  const fetch=async(url,opts)=>{
    const base='https://catalog-model.test/public-bank/'
    assert(String(url).startsWith(base));assert.equal(opts.credentials,'omit')
    const file=String(url).slice(base.length);requests.push(file)
    if(file==='index.json')return new Response(JSON.stringify(manifest))
    assert.equal(file,part);arrived.resolve();await gate.promise
    return scenario==='jump-fail'?new Response('',{status:503,headers:{'Retry-After':'60'}}):new Response(compressed)
  }
  const homePage=()=>{},rememberPosition=()=>{},rememberRoute=()=>{},window={scrollTo(){}}
  const render=()=>{renderCount++;drawerOpen=false;initShell();if(page==='bank'||page==='saved'){R.q.value=filter.q;rows()}}
  ${publicFunctions}
  assemble();rows();R.q.value=filter.q
  const pending=restorePublicCatalog();await arrived.promise
  if(scenario==='route-away')go('lists')
  if(scenario==='drawer-open'||scenario==='drawer-close'){drawerOpen=true;R.nav.focus();if(scenario==='drawer-close'){drawerOpen=false;R.header.focus()}}
  else if(scenario==='nav')R.nav.focus()
  else if(scenario==='search'){R.q.selectionStart=2;R.q.selectionEnd=6;R.q.focus()}
  else if(scenario.startsWith('jump')){
    const j=R.rows.querySelector('input[name="page"]');assert(j,'pagination must exist before release');j.value='2';j.focus()
    if(scenario==='jump-moved')R.header.focus()
  }
  const before={nav:R.nav,header:R.header,q:R.q,focus:doc.activeElement,renderCount}
  gate.resolve();const success=await pending
  const input=R.rows.querySelector('input[name="page"]')
  return {success,status:publicCatalogStatus,requests,drawerOpen,page,navSame:R.nav===before.nav&&R.nav.isConnected,headerSame:R.header===before.header&&R.header.isConnected,qSame:R.q===before.q&&R.q.isConnected,navFocused:doc.activeElement===R.nav,headerFocused:doc.activeElement===R.header,qFocused:doc.activeElement===R.q,qValue:R.q.value,caret:[R.q.selectionStart,R.q.selectionEnd],jumpFocused:doc.activeElement===input,jumpValue:input?.value,localPage,extraRenders:renderCount-before.renderCount,total:R.total.textContent}
})()
`)
const cases=[
 ['nav',{navFocused:true}],
 ['drawer-open',{navFocused:true,drawerOpen:true}],
 ['drawer-close',{headerFocused:true,drawerOpen:false}],
 ['search',{qFocused:true,qValue:'Example 100001',caret:[2,6],total:'1 道'}],
 ['jump',{jumpFocused:true,jumpValue:'2',localPage:1}],
 ['jump-moved',{headerFocused:true,jumpValue:'2',localPage:1}],
 ['jump-fail',{jumpFocused:true,jumpValue:'2',localPage:1,success:false,status:'failed'}],
 ['route-away',{page:'lists',extraRenders:0}]
]
for(const [scenario,expect] of cases)test('public background catalog: '+scenario,async()=>{
  const got=await run(scenario,seeds,inflateCatalog,makeSearch,normalizeProblem,check,manifest,compressed,part,deferred,assert)
  assert.deepEqual(got.requests,['index.json',part])
  for(const [key,value] of Object.entries({success:true,status:'ready',navSame:true,headerSame:true,qSame:true,extraRenders:0,...expect}))assert.deepEqual(got[key],value,key)
})
