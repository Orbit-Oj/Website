import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile,readdir} from 'node:fs/promises'
import {gunzipSync} from 'node:zlib'
import {inflateCatalog,makeSearch} from '../lib/catalog.mjs'
const root=new URL('../public-bank/',import.meta.url)
const keys=new Set(['oj','id','title','level','tags','url','solutionUrl','aliases','estimate','paper'])
test('public bank strictly exposes metadata only; hashes and counts match',async()=>{
  const manifest=JSON.parse(await readFile(new URL('index.json',root)))
  assert.deepEqual(Object.keys(manifest).sort(),['count','counts','items','parts','version'])
  assert.equal(manifest.items.length,0)
  const files=await readdir(new URL('catalog/',root))
  assert.deepEqual(files.sort(),manifest.parts.map(p=>p.file.split('/').pop()).sort())
  for(const p of manifest.parts){
    const rows=JSON.parse(gunzipSync(await readFile(new URL(p.file,root))))
    for(const row of rows){
      assert(Object.keys(row).every(k=>keys.has(k)))
      assert(row.url.startsWith('https://'))
    }
  }
  const bank=await inflateCatalog(manifest,async file=>readFile(new URL(file,root)))
  assert.equal(bank.items.length,41964)
  const search=makeSearch(bank.items)
  assert.equal(search.find('AcWing').length,3)
  assert.equal(search.get('https://www.acwing.com/problem/content/2/').id,'ACW2')
  assert.equal(manifest.counts.ybt,1840)
  assert.equal(search.find("一本通编程启蒙").length,480)
  assert.equal(search.get("https://bas.ssoier.cn/problem_show.php?pid=3001").id,"YBTB1")
  for(const id of ['CF4A','P10086','abc350_f','YBT1000'])assert(search.get(id),id)
  assert.equal(search.get('CF4A').url,'https://codeforces.com/problemset/problem/4/A')
  for(const x of bank.items)assert(!x.detail&&!x.packet&&!x.solution&&!x.detailFile)
  const papers=bank.items.filter(x=>x.paper)
  assert.equal(papers.length,18)
  for(const x of papers){
    assert.match(x.paper.file,/^problems\/ccf\/(?:day[12]|CSP-[JS]2-2025|NOIP2025)\.pdf$/)
    const data=await readFile(new URL(x.paper.file,root));assert.equal(data.subarray(0,4).toString(),'%PDF')
    assert.equal((await import('node:crypto')).createHash('sha256').update(data).digest('hex'),x.paper.sha256)
  }
})
