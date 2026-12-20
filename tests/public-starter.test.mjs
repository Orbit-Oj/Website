import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {gunzipSync,gzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import {buildFastPublicBank,buildPublicStarter} from '../auth-v2/public-index.mjs'

test('actual starter is small, balanced, deterministic and contains only exact public rows',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'orbit-public-starter-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const file=join(dir,'index.bin')
  const {digest,starter}=await buildFastPublicBank(file), zipped=await readFile(file)
  assert.equal(digest,createHash('sha256').update(zipped).digest('hex'))
  assert.ok(Buffer.byteLength(starter)<=96*1024)
  assert.ok(gzipSync(starter).byteLength<=19*1024)
  assert.equal(starter.includes('<'),false,'safe in HTML inline script')
  const full=JSON.parse(gunzipSync(zipped)).items, indexed=new Map(full.map(x=>[x.id,x]))
  const rows=JSON.parse(starter), counts=rows.reduce((s,x)=>(s[x.oj]=(s[x.oj]??0)+1,s),{})
  assert.deepEqual(Object.keys(counts).sort(),['acw','at','cf','lg','ybt'])
  const fullCounts=full.reduce((s,x)=>(!x.paper&&(s[x.oj]=(s[x.oj]??0)+1),s),{})
  const largest=Math.max(...Object.values(counts))
  for(const [oj,n] of Object.entries(counts)){
    assert.ok(n>=Math.min(fullCounts[oj],largest-1),oj+' should be balanced or exhaust its available rows')
  }
  assert.ok(rows.length>=320)
  for(const sample of ['P1001','CF4A','abc350_f','YBT1000','ACW1'])assert.ok(rows.some(x=>x.id===sample))
  for(const row of rows)assert.deepEqual(row,indexed.get(row.id))
  assert.equal(starter,buildPublicStarter(full))
})
