import test from 'node:test'
import assert from 'node:assert/strict'
import {gzipSync} from 'node:zlib'
import {hash} from '../lib/core.mjs'
import {normalizeProblem} from '../lib/github.mjs'
import {packRows,makeSearch,inflateCatalog} from '../lib/catalog.mjs'

const rows=[
  {oj:'cf',id:'CF4A1',level:'900',title:'More',tags:[]},
  {oj:'cf',id:'CF4A',level:'800',title:'Watermelon',tags:['数学']},
  {oj:'lg',id:'P10086',level:'普及',title:'口算比赛',tags:['数学']},
  {oj:'at',id:'abc350_f',level:'F',title:'Transpose',tags:[],aliases:['adt_all_20240723_2_I']},
  {oj:'at',id:'abc001_1',level:'A',title:'Snow',tags:[],aliases:['abc001_A']},
  {oj:'lg',id:'B2001',level:'入门',title:'More',tags:[]}]
const tasks=makeSearch(rows)
test('native IDs, alternate spellings and URLs resolve to canonical IDs',()=>{
  for(const [id,list] of Object.entries({
    CF4A:['ＣＦ４Ａ','cf 4 a','cf-4A','4a','codeforces#P4A','https://codeforces.com/contest/4/problem/A?locale=en','https://codeforces.com/problemset/problem/4/A'],
    P10086:['p10086','洛谷 P10086','LG-P10086','luogu#P10086','https://www.luogu.com.cn/problem/P10086'],
    B2001:['lgB2001'],
    abc350_f:['AT_abc350_f','ABC350F','AT ABC350 F','atcoder abc350 f','adt_all_20240723_2_I','https://atcoder.jp/contests/abc350/tasks/abc350_f'],
    abc001_1:['abc001a','AT_abc001_1','abc001_1'],
    CF4A1:['cf 4 A1']
  })){
    for(const text of list){
      assert.equal(tasks.get(text).id,id)
      assert.deepEqual(tasks.find(text).map(t=>t.id),[id])
    }
  }
  assert.equal(tasks.find('数学').length,2)
  assert.equal(tasks.find('more').length,2)
  assert.equal(tasks.find('CF4').length,2)
  assert.equal(tasks.find('unknown task').length,0)
  assert.equal(tasks.find('口算')[0].id,'P10086')
})

test('ambiguous aliases keep both records and never silently bind a result',()=>{
  const index=makeSearch(rows.slice(3,5).map(x=>({...x,aliases:['round_a']})))
  assert.equal(index.get('round_a'),undefined)
  assert.equal(index.find('round_a').length,2)
})
test('private parts are count-checked, digest-checked and reused only for the same manifest',async()=>{
  const raw=gzipSync(JSON.stringify(rows.slice(1)))
  const part={file:'catalog/lg-1.json.gz',sha256:await hash(raw),count:rows.length-1}
  const manifest={version:2,count:rows.length,items:rows.slice(0,1),parts:[part]}
  const first=await inflateCatalog(manifest,async()=>raw)
  assert.deepEqual(first.items,rows)
  assert.equal(await inflateCatalog(manifest,()=>assert.fail(),first),first)
  await assert.rejects(inflateCatalog(manifest,async()=>Buffer.from('truncated')))
  await assert.rejects(inflateCatalog({...manifest,count:77},async()=>raw,first))
  await assert.rejects(inflateCatalog({...manifest,parts:[{...part,file:'../bad'}]},()=>raw))
  assert.throws(()=>normalizeProblem({...rows[0],paper:{file:'bad',page:0,source:'javascript:alert(1)'}}))
})
test('streamed Luogu samples, NDJSON, JSONL and Orbit JSON with no privileged file references',async()=>{
  const original={pid:'P10086',tags:['数学'],difficulty:3,title:'口算',description:'<script>unsafe</script>',samples:[['1','2'],['3','4']]}
  const input=[original,{...rows[4],detailFile:'problems/secret.json'}].map(x=>JSON.stringify(x)).join('\r\n')
  const zip=gzipSync(input)
  const data=await Array.fromAsync(packRows(new Blob([zip]).stream(),'example.ndjson.gz'))
  assert.equal(data[0].detail.samples.length,2)
  assert.equal(data[0].level,'普及')
  assert.equal(data[1].detailFile,undefined)
  assert.equal((await Array.fromAsync(packRows(new Blob([input]).stream(),'tasks.jsonl'))).length,2)
  assert.equal((await Array.fromAsync(packRows(new Blob([JSON.stringify({items:rows})]).stream(),'tasks.json'))).length,6)
  await assert.rejects(Array.fromAsync(packRows(new Blob([zip.subarray(0,-3)]).stream(),'damaged.ndjson.gz')))
  await assert.rejects(Array.fromAsync(packRows(new Blob([input+'\nINVALID']).stream(),'broken.jsonl')))
})

test('old AtCoder live IDs and offset contest letters are distinct from URL slugs',()=>{
  const tasks=makeSearch([
    {...rows[3],id:'atcoder13live_a',aliases:[]},
    {...rows[3],id:'arc059_c',aliases:['arc059_E']},
    {...rows[3],id:'arc059_a',aliases:['arc059_C']}
  ])
  assert.equal(tasks.find('atcoder13live_a')[0].id,'atcoder13live_a')
  assert.equal(tasks.find('ATCODER13LIVEA')[0].id,'atcoder13live_a')
  assert.equal(tasks.find('AT_arc059_c')[0].id,'arc059_c')
  assert.equal(tasks.find('https://atcoder.jp/contests/arc059/tasks/arc059_c')[0].id,'arc059_c')
  assert.equal(tasks.find('ARC059C')[0].id,'arc059_a')
  assert.equal(tasks.find('ARC059E')[0].id,'arc059_c')
})

test('bank browsing has natural ID order without changing search relevance or catalog input',()=>{
  const mixed=[
    ['lg','P4779'],['lg','P10010'],['lg','B2002'],['lg','P1002'],
    ['cf','CF120A'],['at','abc100_a'],['lg','B2001'],['lg','P1001'],['cf','CF4A10'],
    ['ybt','YBT10000'],['cf','CF4A2'],['at','abc099_a'],['cf','CF4A'],['ybt','YBT1000'],
    ['orbit','O1001'],['lg','SP2'],['lg','SP1']
  ].map(([oj,id])=>({oj,id,title:'Example '+id,tags:[]}))
  const index=makeSearch(mixed)
  const ids=list=>list.map(x=>x.id)
  assert.deepEqual(ids(index.browse('  ')),[
    'O1001','P1001','P1002','P4779','P10010','B2001','B2002','SP1','SP2',
    'CF4A','CF4A2','CF4A10','CF120A','abc099_a','abc100_a','YBT1000','YBT10000'
  ])
  assert.equal(index.browse(''),index.browse('  '))
  assert.deepEqual(ids(index.browse('https://www.luogu.com.cn/problem/P1002')),['P1002'])
  assert.deepEqual(ids(index.browse('CF4')),ids(index.find('CF4')))
  assert.equal(index.find(''),mixed)
  assert.equal(mixed[0].id,'P4779')
})

test('bare problem numbers match every platform that actually has that number',()=>{
  const index=makeSearch([
    ['ybt','YBT1001'],['lg','P1001'],['lg','B1001'],['orbit','O1001'],
    ['cf','CF1001B'],['cf','CF1001A'],['lg','P10010'],['at','abc100_1'],
    ['ybt','YBT1337'],
  ].map(([oj,id])=>({oj,id,title:id,tags:[]})))
  assert.deepEqual(index.find('１００１').map(x=>x.id),['O1001','P1001','B1001','YBT1001','CF1001A','CF1001B'])
  assert.equal(index.get('1001'),undefined)
  assert.equal(index.get('1337')?.id,'YBT1337')
  for(const q of ['YBT1001','一本通1001','https://ybt.ssoier.cn/problem_show.php?pid=1001']){
    assert.deepEqual(index.find(q).map(x=>x.id),['YBT1001'])
  }
  assert.deepEqual(index.find('P1001').map(x=>x.id),['P1001'])
  assert.deepEqual(index.find('CF1001A').map(x=>x.id),['CF1001A'])
})
