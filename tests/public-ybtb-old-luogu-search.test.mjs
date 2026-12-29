import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {inflateCatalog,makeSearch} from '../lib/catalog.mjs'
// Only frozen public assets and locally typed URL strings. No external fetch.
const read=p=>readFileSync(new URL(p,import.meta.url))
const asset=p=>read('../public-bank/'+p)
const rows=[...JSON.parse(read('../app/seeds.json')),...(await inflateCatalog(JSON.parse(asset('index.json')),async p=>asset(p))).items]
const index=makeSearch(rows),ids=items=>items.map(x=>x.id)
assert.equal(rows.length,41972)
test('both beginner number sequences include the exact real public record, without excluding same-number platforms',()=>{
 const beginners=rows.filter(x=>x.oj==='ybt'&&/^YBTB\d+$/.test(x.id))
 assert.equal(beginners.length,480)
 for(const x of beginners){
  assert.deepEqual(index.find(x.id),[x])
  for(const alias of x.aliases||[]){
   assert.match(alias,/^YBTB\d+$/)
   assert.deepEqual(index.find(alias),[x])
  }
  const numbers=new Set([x.id,...x.aliases||[]].map(a=>a.slice(4)))
  for(const n of numbers){
   const matches=index.find(n)
   assert.equal(matches.filter(a=>a===x).length,1)
   assert.equal(new Set(matches).size,matches.length)
   assert.equal(index.get(n),matches.length===1?matches[0]:undefined)
  }
  assert.deepEqual(index.find(x.url),[x])
 }
 assert.deepEqual(ids(index.find('1')),['YBTB1','ACW1','CF1A','CF1B','CF1C'])
 assert.deepEqual(ids(index.find('3001')),['P3001','YBTB1'])
 // Real index is not a uniform +3000 offset; preserve the recorded mapping.
 assert.deepEqual(ids(index.find('3450')),['P3450','YBTB448'])
 assert.equal(index.get('YBTB3001').id,'YBTB1')
 assert.equal(index.get('3001'),undefined)
})
test('synthetic collisions and repeated aliases never duplicate a row or hide ambiguity',()=>{
 const item=(oj,id,aliases=[])=>({oj,id,aliases,title:id,tags:[]})
 const s=makeSearch([
  item('lg','P42'),item('cf','CF42A'),item('ybt','YBT42'),
  item('ybt','YBTB42',['YBTB42','YBTB3001','YBTB3001','UNRELATED99']),
  item('ybt','YBTB43',['YBTB3001','YBTB4000']),
  item('orbit','O888',['YBTB99'])
 ])
 assert.deepEqual(ids(s.find('42')),['P42','YBT42','YBTB42','CF42A'])
 assert.deepEqual(ids(s.find('3001')),['YBTB42','YBTB43'])
 assert.equal(s.get('3001'),undefined)
 assert.equal(s.get('YBTB3001'),undefined)
 assert.equal(s.get('4000').id,'YBTB43')
 assert.equal(s.get('99'),undefined)
 assert.deepEqual(ids(s.find('YBTB43')),['YBTB43'])
})
test('modern and legacy Luogu public textual URLs select exactly P1001; invalid hosts or paths do not',()=>{
 const all=['https://www.luogu.com.cn/problem/P1001','https://www.luogu.com.cn/problemnew/show/P1001','http://luogu.com.cn/problemnew/show/P1001/','www.luogu.com/problemnew/show/p1001','https://www.luogu.com.cn/problemnew/show/P1001?source=test#example','https://www.luogu.com.cn/problem/solution/P1001']
 for(const q of all){assert.deepEqual(ids(index.find(q)),['P1001']);assert.equal(index.get(q)?.id,'P1001')}
 for(const q of ['https://www.luogu.com.cn.evil.test/problemnew/show/P1001','https://not-luogu.com.cn/problemnew/show/P1001','https://www.luogu.com.cn/problemnew/show/P1001anything','https://www.luogu.com.cn/problemnew/show/P1001/other','https://www.luogu.com.cn/problemnew/another/P1001','https://www.luogu.com.cn/problemnew/show/P','https://www.luogu.com.cn/problemnew/show/B2001']){
  assert.deepEqual(index.find(q),[]);assert.equal(index.get(q),undefined)
 }
 assert.deepEqual(ids(index.find('P1177')),['P1177'])
 assert.deepEqual(ids(index.find('ACW1')),['ACW1'])
 const keyword=index.find('排序')
 assert.ok(keyword.some(x=>x.id==='P1177'));assert.ok(keyword.length>1)
 assert.deepEqual(index.browse('排序'),keyword)
})
