import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {inflateCatalog} from '../lib/catalog.mjs'
const src=readFileSync(new URL('../app/portal.mjs',import.meta.url),'utf8')
const cut=(a,b)=>{const i=src.indexOf(a),j=src.indexOf(b,i+1);assert(i>=0&&j>i,a);return src.slice(i,j)}
const scheme=cut('const scheme=[','function setPrefs(){')
const home=cut('function homePage(){','function personalLists(){')
const ui=readFileSync(new URL('../app/ui.mjs',import.meta.url),'utf8')
const rangeStart=ui.indexOf('function staticGuestDirectoryIncomplete('),rangeEnd=ui.indexOf('// A GitHub guest',rangeStart)
assert(rangeStart>=0&&rangeEnd>rangeStart)
const range=ui.slice(rangeStart,rangeEnd)

// Only the public homepage function and classification helpers are evaluated.
const create=()=>Function(String.raw`
let bank=[],me=null,orbitHostedFrontDoor=true,publicCatalogStatus='ready'
const node={innerHTML:''},$=()=>node,noop=()=>'',h=String,prettyDay=()=> 'today',nameMe=()=>'',packs=()=>[],upcoming=()=>null,visibleTopics=()=>[],focusCard=()=>'',heading=()=>'',more=()=>'',ico=()=>'',partialPublicBank=()=>false,listLine=()=>'',topicLine=()=>'',bindings=()=>'',btn=()=>'',profileNumbers=()=>'',mailUiAvailable=()=>true,managedMailAvailable=()=>false
${scheme}
${range}
${home}
const count=homePublicCounts
let optimizedCalls=0
homePublicCounts=()=>{optimizedCalls++;return count()}
return {
  check(items,hosted=true,guest=true){
    bank=items;orbitHostedFrontDoor=hosted;me=guest?null:{}
    const expected=scheme.map((_,i)=>items.filter(x=>inSection(x,i)).length)
    const calls=optimizedCalls;homePage()
    const rendered=[...node.innerHTML.matchAll(/<small>(\d+) 道<\/small>/g)].map(x=>Number(x[1]))
    return {expected,rendered,optimizedCalls:optimizedCalls-calls}
  }
}
`)()
const seed=JSON.parse(readFileSync(new URL('../app/seeds.json',import.meta.url),'utf8'))
const asset=p=>readFileSync(new URL('../public-bank/'+p,import.meta.url))
const index=JSON.parse(asset('index.json'))
const full=[...seed,...(await inflateCatalog(index,async p=>asset(p))).items]
assert.equal(full.length,41972)
const check=(m,items,hosted=true,guest=true)=>{
  const {expected,rendered,optimizedCalls}=m.check(items,hosted,guest)
  assert.deepEqual(rendered,expected)
  assert.equal(optimizedCalls,Number(hosted&&guest))
  assert.equal(rendered.at(-1),items.length)
  return expected
}
test('public homepage section counts equal every existing filter over seed and real public catalog',()=>{
  const m=create()
  assert.equal(check(m,seed).at(-1),8)
  const first=check(m,full)
  assert.deepEqual(check(m,full),first)
  check(m,full.slice().reverse())
  check(m,full.slice(0,1000))
  assert.deepEqual(check(m,full),first)
})
test('section counts reflect duplicate tags, import, update, remove, same-array tag change and failed load fallback',()=>{
  const m=create(),local={id:'fixture',tags:['数组','数组','排序','数学','动态规划','DP','栈','树','DFS','字符串','回文','贪心']},blank={id:'no-tag',tags:[]}
  const data=[local,blank]
  assert.deepEqual(check(m,data),[1,1,1,1,1,1,1,2])
  local.tags.splice(0,local.tags.length,'未知')
  assert.deepEqual(check(m,data),[0,0,0,0,0,0,0,2])
  const imported=[...full,...data]
  check(m,imported)
  local.tags.push('数学')
  check(m,imported)
  check(m,imported.filter(x=>x!==local))
  check(m,[])
  check(m,seed) // failed public load must retain seed-only truthful counts
  check(m,full)
})
test('non-hosted or member homepage uses existing counting path',()=>{
  const m=create()
  check(m,seed,false,true)
  check(m,seed,true,false)
  check(m,seed,false,false)
})
