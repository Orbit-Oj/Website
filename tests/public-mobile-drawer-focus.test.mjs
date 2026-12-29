import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

// Model only the live public drawer and existing delegated close handlers.
// Simulate inert focus removal when a focused navigation becomes unavailable.
const text=p=>readFileSync(new URL(p,import.meta.url),'utf8')
const portal=text('../app/portal.mjs'),ui=text('../app/ui.mjs')
const cut=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i+1);assert(i>=0&&j>i,a);return s.slice(i,j)}
const drawer=cut(portal,'function drawer(open){','function githubAvatarImage')
const keyboard=cut(portal,"document.addEventListener('keydown',e=>{","matchMedia('(max-width:820px)').addEventListener('change'")
const viewport=cut(portal,"matchMedia('(max-width:820px)').addEventListener('change'","function findProblem()")
const shade=cut(ui,"  if(e.target.id==='shade')","  const b=e.target.closest('button[data-a]')")
const actions=cut(portal,"  if(a==='drawer')drawer(true)","  if(a==='find')findProblem()")
const create=Function('config',`
 let open=false,navInert=config.mobile!==false,shellInert=false,focusCalls=[],active='body',onKey,onViewport
 let orbitHostedFrontDoor=config.hosted!==false,me=config.member?{}:null,modal={open:false},mobile=config.mobile!==false
 const actual=()=>({...{open,navInert,shellInert,active},expanded,focusCalls:[...focusCalls]})
 let expanded='false'
 const trigger={isConnected:true,setAttribute(k,v){if(k==='aria-expanded')expanded=v},focus(options){if(!shellInert&&mobile){active='trigger';focusCalls.push({target:'trigger',options})}}}
 const activeNav={isConnected:true,focus(){if(!navInert){active='nav';focusCalls.push({target:'nav'})}}}
 const nav={isConnected:true,contains:node=>node===activeNav||node===nav,querySelector:()=>activeNav,get inert(){return navInert},set inert(value){navInert=value;if(value&&active==='nav')active='body'}}
 const shell={get inert(){return shellInert},set inert(value){shellInert=value;if(value&&active==='trigger')active='body'}}
 const body={isConnected:true,classList:{toggle(key,value){assertDrawerClass(key);open=value},contains(key){assertDrawerClass(key);return open}}}
 const assertDrawerClass=key=>{if(key!=='drawer-open')throw Error('Unexpected drawer class')}
 const detached={isConnected:false},external={isConnected:true},documentElement={isConnected:true},shadeNode={isConnected:true,contains:node=>node===shadeNode}
 const document={body,documentElement,get activeElement(){return {body,nav:activeNav,trigger,documentElement,shade:shadeNode,detached,none:null}[active]??(active==='none'?null:external)},querySelectorAll:()=>[trigger],addEventListener:(type,cb)=>{if(type==='keydown')onKey=cb}}
 const $=s=>s==='#side'?nav:s==='.shell'?shell:s==='#shade'?shadeNode:s==='[data-a=drawer]'?trigger:null
 const matchMedia=()=>({matches:mobile,addEventListener:(_,cb)=>{onViewport=cb}})
 const findProblem=()=>{modal.open=true;active='dialog'}
 ${drawer}
 ${keyboard}
 ${viewport}
 const handleShade=e=>{${shade}}
 const act=a=>{${actions}}
 return {
  open(){act('drawer')},escape(){onKey({key:'Escape',preventDefault(){}})},
  shade(){handleShade({target:{id:'shade'}})},close(){act('drawer-close')},
  routeOrRefresh(){drawer(false)},
  viewport(value){mobile=value;onViewport()},
  focus(name){active=name},showModal(){modal.open=true;active='dialog'},
  state:actual, modal:()=>modal.open
 }
`)
test('explicit mobile guest Escape, shade and button close restore menu trigger',()=>{
 for(const action of ['escape','shade','close']){
  const m=create({});m.focus('trigger');m.open()
  assert.deepEqual([m.state().open,m.state().active,m.state().navInert,m.state().shellInert,m.state().expanded],[true,'nav',false,true,'true'])
  m[action]();const a=m.state()
  assert.deepEqual([a.open,a.active,a.navInert,a.shellInert,a.expanded],[false,'trigger',true,false,'false'],action)
  if(action!=='close')assert.deepEqual(a.focusCalls.at(-1),{target:'trigger',options:{preventScroll:true}})
 }
})
test('Escape and shade when drawer is closed never alter active input or dialog',()=>{
 const m=create({});m.focus('search');const a=m.state();m.escape();m.shade();assert.deepEqual(m.state(),a)
 m.showModal();const b=m.state();m.escape();assert.deepEqual(m.state(),b);assert.equal(m.modal(),true)
})
test('automatic redraw, route and viewport closures do not steal focus; open dialog is left alone',()=>{
 for(const action of ['routeOrRefresh','viewport']){
  const m=create({});m.open();m.focus('external');const before=m.state().focusCalls.length
  if(action==='viewport')m.viewport(false);else m.routeOrRefresh()
  assert.equal(m.state().open,false);assert.equal(m.state().active,'external');assert.equal(m.state().focusCalls.length,before)
 }
 const m=create({});m.open();m.showModal();const before=m.state().focusCalls.length;m.escape()
 assert.equal(m.state().open,false);assert.equal(m.state().active,'dialog');assert.equal(m.state().focusCalls.length,before);assert.equal(m.modal(),true)
})
test('nonhosted, desktop and member drawer handlers retain original close semantics',()=>{
 for(const config of [{hosted:false},{member:true},{mobile:false}]){
  for(const action of ['escape','shade']){
   const m=create(config);m.open();const before=m.state().focusCalls.length;m[action]()
   assert.equal(m.state().open,false);assert.equal(m.state().focusCalls.length,before)
  }
 }
})

test('explicit close preserves a connected external focus but restores after navigation, shade or lost focus',()=>{
 for(const action of ['escape','shade']){
  for(const location of ['external','trigger','body','documentElement','detached','none','shade','nav']){
   const m=create({});m.open();m.focus(location);m[action]()
   assert.equal(m.state().open,false)
   assert.equal(m.state().active,location==='external'?'external':'trigger',action+' '+location)
   if(location==='trigger')assert.equal(m.state().focusCalls.length,1,'do not unnecessarily refocus an already connected trigger')
   if(location==='external')assert.equal(m.state().focusCalls.length,1,'do not steal a connected external focus')
   else if(location!=='trigger')assert.deepEqual(m.state().focusCalls.at(-1),{target:'trigger',options:{preventScroll:true}})
  }
 }
})
