import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {prepareOutputCompare,outputComparePage,outputComparePageHide} from '../app/output-compare.mjs'

// Minimal isolated DOM, not a browser. It instantiates the exact bundled
// public component including its live handlers, mirrors focus and detachment,
// and refuses all network/persistence APIs. All text is synthetic.
function createModel(){
 const fakeDoc={body:{},documentElement:{dataset:{theme:'light'}}}
 fakeDoc.activeElement=fakeDoc.body
 class Field{
  constructor(attrs={},shadow){this.attrs=attrs;this.shadow=shadow;this.value=attrs.value||'';this.checked='checked'in attrs;this.hidden='hidden'in attrs;this.disabled='disabled'in attrs;this.data='';this.children=[];this.listeners={};this.classList={toggle(){}};this.open=false}
  set textContent(x){this.data=String(x);this.children=[]}
  get textContent(){return this.data+this.children.map(x=>x.textContent).join('')}
  setAttribute(k,v){this.attrs[k]=String(v)}
  get isConnected(){return this.shadow?.host.connected===true}
  addEventListener(name,fn){(this.listeners[name]??=[]).push(fn)}
  async fire(name){for(const fn of this.listeners[name]||[])await fn({target:this})}
  click(){return this.disabled?Promise.resolve():this.fire('click')}
  focus(){if(this.isConnected){this.shadow.activeElement=this;fakeDoc.activeElement=this.shadow.host}}
  select(){this.selected=true}
  scrollIntoView(){}
  replaceChildren(...nodes){this.children=nodes;this.data=''}
  querySelector(selector){return this.slots?.[selector]||null}
 }
 const parseAttrs=s=>Object.fromEntries([...s.matchAll(/([\w-]+)="([^"]*)"/g)].map(m=>[m[1],m[2]]))
 class Shadow{
  constructor(host){this.host=host;this.activeElement=null;this.fields={};this.radios=[]}
  append(style,fragment){
   this.style=style.textContent;this.markup=fragment.html
   for(const m of this.markup.matchAll(/<([a-z][\w-]*)\b([^>]*)>/g)){
    const a=parseAttrs(m[2]);for(const k of ['hidden','checked','disabled'])if(new RegExp('(?:^|\\s)'+k+'(?:\\s|$)').test(m[2]))a[k]=''
    if(a.id)this.fields[a.id]=new Field(a,this)
    if(a.name==='mode')this.radios.push(new Field(a,this))
   }
   for(const id of ['expected-side','actual-side'])this.fields[id].slots=Object.fromEntries(['.position','.symbol','.unit','.context'].map(k=>[k,new Field({},this)]))
  }
  getElementById(id){assert(this.fields[id],'actual tool markup ID missing: '+id);return this.fields[id]}
  querySelectorAll(s){assert.equal(s,'input[name=mode]');return this.radios}
  querySelector(s){assert.equal(s,'input[name=mode]:checked');return this.radios.find(n=>n.checked)}
 }
 class Host{
  constructor(){this.dataset={};this.connected=false}
  attachShadow(opts){assert.deepEqual(opts,{mode:'open'});return this.shadowRoot=new Shadow(this)}
  remove(){this.connected=false;this.shadowRoot.activeElement=null;if(fakeDoc.activeElement===this)fakeDoc.activeElement=fakeDoc.body;if(this.parent)this.parent.child=null}
 }
 fakeDoc.createElement=tag=>{
  if(tag==='div')return new Host()
  if(tag==='template'){const t={innerHTML:''};t.content={cloneNode:()=>({html:t.innerHTML})};return t}
  assert(['style','mark'].includes(tag));return new Field()
 }
 fakeDoc.createTextNode=text=>({textContent:text})
 const newView=()=>({child:null,append(host){this.child=host;host.connected=true;host.parent=this}})
 let calls=[],copyBehavior=()=>Promise.resolve()
 const navigator={clipboard:{writeText(text){calls.push(text);return copyBehavior()}}}
 const forbidden=['fetch','XMLHttpRequest','WebSocket','localStorage','sessionStorage','indexedDB']
 const saved=new Map([...forbidden,'document','navigator'].map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]))
 for(const k of forbidden)Object.defineProperty(globalThis,k,{configurable:true,get(){throw Error('public tool may not access '+k)}})
 Object.defineProperty(globalThis,'document',{configurable:true,value:fakeDoc})
 Object.defineProperty(globalThis,'navigator',{configurable:true,value:navigator})
 const restore=()=>{prepareOutputCompare('home',0,null);for(const [k,d] of saved){if(d)Object.defineProperty(globalThis,k,d);else delete globalThis[k]}}
 const open=(serial=1,scope=null,focus=null)=>{const view=newView();outputComparePage(view,serial,scope,focus,'light');const host=view.child;return {host,view,shadow:host.shadowRoot,$:id=>host.shadowRoot.getElementById(id)}}
 const text=async(tool,id,value)=>{tool.$(id).value=value;await tool.$(id).fire('input')}
 const mode=async(tool,value)=>{for(const r of tool.shadow.radios)r.checked=r.value===value;await tool.shadow.radios.find(r=>r.checked).fire('change')}
 return {fakeDoc,open,text,mode,calls,setCopy:fn=>{copyBehavior=fn},restore}
}
function clearedDerived(t){
 assert.equal(t.$('result').hidden,true)
 assert.equal(t.$('report').value,'');assert.equal(t.$('copy-status').textContent,'')
 assert.equal(t.$('copy').disabled,true);assert.equal(t.$('report-details').open,false)
 for(const id of ['difference-title','expected-stats','actual-stats','equal-note','outcome'])assert.equal(t.$(id).textContent,'',id)
 for(const id of ['expected-side','actual-side'])for(const selector of ['.position','.symbol','.unit','.context'])assert.equal(t.$(id).querySelector(selector).textContent,'',id+selector)
}
test('public output comparator: original UI rules, UTF16 refusal, erase stale derived text, explicit copy',async()=>{
 const m=createModel();try{
  const t=m.open();assert.equal(t.$('expected').attrs.maxlength,undefined)
  assert.match(t.shadow.markup,/离开本工具、刷新页面或切换身份会自动清空/)
  await t.$('compare').click();assert.match(t.$('result-heading').textContent,/一致/)
  await m.text(t,'expected','中😀\t2\n');await m.text(t,'actual','中😀 3\n')
  await t.$('compare').click();assert.match(t.$('result-heading').textContent,/不同/)
  assert.match(t.$('expected-side').querySelector('.position').textContent,/第 1 行，第 3 列/)
  assert.equal(t.$('expected-side').querySelector('.context').children[1].textContent,'⇥')
  assert.equal(m.calls.length,0)
  await t.$('copy').click();assert.equal(m.calls.length,1);assert.match(m.calls[0],/首次不同/)
  await m.mode(t,'token');clearedDerived(t);assert.equal(t.$('expected').value,'中😀\t2\n')
  await t.$('compare').click();assert.match(t.$('difference-title').textContent,/第 2 个 token/)
  await m.text(t,'actual','中😀 2\n');clearedDerived(t)
  await t.$('compare').click();assert.match(t.$('result-heading').textContent,/一致/)
  assert.match(t.$('equal-note').textContent,/原文本并不完全相同/)
  m.setCopy(()=>Promise.reject(Error('fixture clipboard unavailable')));await t.$('copy').click()
  assert.equal(t.$('report-details').open,true);assert.equal(t.$('report').selected,true)
  await t.$('clear').click();clearedDerived(t);assert.equal(t.$('expected').value,'');assert.equal(t.$('actual').value,'')
  const atLimit='😀'.repeat(100000),over=atLimit+'x'
  await m.text(t,'expected',atLimit);assert.equal(t.$('compare').disabled,false)
  await m.text(t,'expected',over);assert.equal(t.$('compare').disabled,true);assert.equal(t.$('expected').value,over);assert.match(t.$('notice').textContent,/未截断/)
  await t.$('compare').click();clearedDerived(t)
  await t.$('clear').click()
  await m.text(t,'expected','<example value=x>');await m.text(t,'actual','<example value=y>')
  await m.mode(t,'exact');await t.$('compare').click();assert.match(t.$('expected-side').querySelector('.context').textContent,/example␠value/)
 }finally{m.restore()}
})
test('public output comparator: same view retains focus and input; scope, leave and pagehide erase; late copy does not revive',async()=>{
 const m=createModel();try{
  let t=m.open(1,'synthetic-scope-A')
  await m.text(t,'expected','synthetic alpha');await m.text(t,'actual','synthetic beta');await t.$('compare').click()
  t.$('expected').focus()
  const focus=prepareOutputCompare('outputCompare',1,'synthetic-scope-A');assert.equal(focus,t.$('expected'))
  t.host.remove();const next=m.open(1,'synthetic-scope-A',focus)
  assert.equal(next.host,t.host);assert.equal(next.$('expected').value,'synthetic alpha');assert.equal(next.shadow.activeElement,next.$('expected'));assert.equal(next.$('result').hidden,false)
  let resolveCopy;m.setCopy(()=>new Promise(r=>{resolveCopy=r}));const pending=next.$('copy').click();assert.equal(m.calls.length,1)
  prepareOutputCompare('bank',1,'synthetic-scope-A')
  assert.equal(next.host.connected,false);assert.equal(next.$('expected').value,'');assert.equal(next.$('actual').value,'');clearedDerived(next)
  resolveCopy();await pending;clearedDerived(next)
  t=m.open(1,'synthetic-scope-A');assert.notEqual(t.host,next.host);assert.equal(t.$('expected').value,'')
  await m.text(t,'expected','original');await m.text(t,'actual','changed');await t.$('compare').click()
  prepareOutputCompare('outputCompare',1,'synthetic-scope-B');assert.equal(t.host.connected,false);clearedDerived(t);assert.equal(t.$('expected').value,'')
  const b=m.open(1,'synthetic-scope-B');assert.equal(b.$('actual').value,'')
  await m.text(b,'expected','x');await m.text(b,'actual','y');await b.$('compare').click();outputComparePageHide()
  assert.equal(b.host.connected,true);assert.equal(b.$('expected').value,'');assert.equal(b.$('actual').value,'');clearedDerived(b)
  await m.text(b,'expected','x');prepareOutputCompare('outputCompare',2,'synthetic-scope-B');assert.equal(b.host.connected,false);assert.equal(b.$('expected').value,'')
 }finally{m.restore()}
})
test('output compare is included only in public static normal navigation; existing route history does not include tool text',()=>{
 const ui=readFileSync(new URL('../app/ui.mjs',import.meta.url),'utf8'),portal=readFileSync(new URL('../app/portal.mjs',import.meta.url),'utf8')
 assert.match(ui,/!orbitReadPreview&&startView==='outputCompare'/)
 assert.match(ui,/!orbitReadPreview&&page==='outputCompare'\)outputComparePage/)
 assert.match(portal,/\.\.\.\(!orbitReadPreview\?\['outputCompare'\]:\[\]\)/)
 const history=portal.slice(portal.indexOf('function rememberRoute('),portal.indexOf('function rememberPosition('))
 assert.doesNotMatch(history,/outputCompare|expected|actual|report/)
})
