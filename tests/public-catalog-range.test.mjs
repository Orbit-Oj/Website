import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {inflateCatalog,makeSearch,acwingNumber} from '../lib/catalog.mjs'
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8'),asset=p=>readFileSync(new URL('../public-bank/'+p,import.meta.url))
const ui=read('../app/ui.mjs'),portal=read('../app/portal.mjs')
const cut=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i+1);assert(i>=0&&j>i,a);return s.slice(i,j)}
const note=cut(ui,'function catalogGuestNote(){','// A GitHub guest'),rows=cut(ui,'function problemPageNumbers(current,total){','\nlet statusLine=')
const scheme=cut(portal,'const scheme=[','function setPrefs(){'),home=cut(portal,'function homePage(){','function personalLists(){'),profile=cut(portal,'function profileNumbers(','function platformIcon(')
const seed=JSON.parse(read('../app/seeds.json')),manifest=JSON.parse(asset('index.json'))
const full=[...seed,...(await inflateCatalog(manifest,async p=>asset(p))).items]
assert.equal(full.length,41972)
const render=Function('bank','publicCatalogStatus','config','makeSearch','acwingNumber',String.raw`
const view={innerHTML:''},row={innerHTML:''},total={textContent:''},$=s=>({'#view':view,'#rows':row,'#total':total})[s]||null
const orbitHostedFrontDoor=config.hosted!==false,me=config.member?{}:null,partialPublicBank=()=>!!config.cleanPartial,hasPublicStarter=()=>false
const taskSearch=makeSearch(bank),page=config.saved?'saved':'bank';let localPage=1
const filter={q:config.query||'',zone:null,oj:'',tag:'',difficulty:'',hide:false},taskFilter='all',progressKeys={has:()=>false},finished=()=>false
const h=String,ico=()=>'',icon=(a,t)=>'<button data-a="'+a+'">'+t+'</button>',btn=icon,blank=(_k,t,d,a)=>'<h2>'+t+'</h2><p>'+d+'</p>'+a,ext=()=>'',problemChip=()=>'',problemContestTags=()=>'',problemAlgorithmTags=()=>'',sourceType=()=>'',platName={orbit:'Orbit',cf:'CF',lg:'Luogu',at:'AtCoder',ybt:'YBT',acw:'AcWing'},local=()=>false,bankLevel=x=>x.level,bankDifficultyKey=(o,l)=>o+':'+l,bankDifficultyLabel=x=>x.level,problemDifficultyTone=()=>''
const prettyDay=()=>'',nameMe=()=>'',packs=()=>[],upcoming=()=>null,visibleTopics=()=>[],focusCard=()=>'',heading=()=>'',more=()=>'',listLine=()=>'',topicLine=()=>'',bindings=()=>'',mailUiAvailable=()=>true,managedMailAvailable=()=>false,ring=(a,b)=>'ratio '+a+'/'+b
${note}
${scheme}
${profile}
${home}
${rows}
homePage();rows()
return {home:view.innerHTML,total:total.textContent,rows:row.innerHTML,note:catalogGuestNote()}
`)
const model=(items,status,settings={})=>render(items,status,settings,makeSearch,acwingNumber)
test('ordinary GitHub guest homepage and bank distinguish idle/loading/failed ranges, then recover truthful complete count',()=>{
 for(const [status,word]of [['idle','尚未加载'],['loading','正在加载'],['failed','本次加载失败']]){
  const x=model(seed,status)
  assert.match(x.home,/已载入 8 道/);assert.match(x.home,new RegExp(word))
  assert.match(x.home,/仅统计已载入的题目/)
  assert.doesNotMatch(x.home,/ratio 0\/8/)
  assert.equal(x.total,'已载入范围：8 道匹配')
  assert.ok(x.note.includes(word));assert.equal(x.note.includes('reloadPublic'),status==='failed')
  assert.equal(x.home.includes('reloadPublic'),status==='failed')
 }
 const complete=model(full,'ready')
 assert.match(complete.home,/<small>41972 道<\/small>/);assert.doesNotMatch(complete.home,/已载入 41972/)
 assert.doesNotMatch(complete.home,/仅统计已载入的题目|完整公开题库本次加载失败/)
 assert.equal(complete.total,'41972 道');assert.equal(complete.note.includes('reloadPublic'),false)
})
test('ordinary and AcWing no-match messages never claim absence before full catalog; filtered groups/rows stay intact',()=>{
 const q='not-a-real-problem-here-zzzz'
 const failed=model(seed,'failed',{query:q})
 assert.equal(failed.total,'已载入范围：0 道匹配')
 assert.match(failed.rows,/已载入的题目里暂无匹配/);assert.match(failed.rows,/本次加载失败/)
 assert.doesNotMatch(failed.rows,/没有找到题目/)
 const known=model(seed,'loading',{query:'O1001'})
 assert.equal(known.total,'已载入范围：1 道匹配');assert.match(known.rows,/task:O1001/)
 const exact=model(full,'ready',{query:'ACW1'})
 assert.equal(exact.total,'1 道');assert.match(exact.rows,/task:ACW1/)
 assert.match(model(seed,'failed',{query:'ACW999999'}).rows,/暂无法确认是否收录/)
 assert.match(model(full,'ready',{query:'ACW999999'}).rows,/未收录/)
 const ready=model(full,'ready',{query:q})
 assert.equal(ready.total,'0 道');assert.match(ready.rows,/没有找到题目/)
 assert.doesNotMatch(ready.rows,/已载入的题目里暂无匹配/)
})
test('scope limited to ordinary GitHub public guest pages, legacy and member semantics unchanged',()=>{
 for(const config of [{hosted:false},{member:true}]){
  const x=model(seed,'failed',config)
  assert.equal(x.total,'8 道');assert.doesNotMatch(x.home,/已载入 8 道|完整公开题库本次加载失败/)
  assert.match(x.home,/ratio 0\/8/)
 }
 const clean=model(seed,'failed',{hosted:false,cleanPartial:true})
 assert.equal(clean.total,'已载入范围：8 道匹配')
 assert.match(clean.home,/已载入 8 道/)
 assert.doesNotMatch(clean.home,/完整公开题库本次加载失败/)
})
