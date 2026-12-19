// Optional cross-repository check. Run with node tests/verify-local.mjs ../Database.
import {inflateCatalog,makeSearch} from '../lib/catalog.mjs'
import {readFileSync as read} from 'node:fs'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'

const root=resolve(process.argv[2]||'../Database')
const {items}=await inflateCatalog(JSON.parse(read(resolve(root,'index.json'))),p=>read(resolve(root,p)))
const search=makeSearch(items)
let aliases=0
for(const task of items){
  const id=task.id
  for(const q of [id,task.url,id.toUpperCase(),...(task.oj==='at'?['AT_'+id]:[])]){
    assert.equal(search.get(q)?.id,id,q)
    assert.equal(search.find(q)[0]?.id,id,q)
  }
  if(task.oj==='at'){
    for(const k of task.aliases||[]){
      aliases++
      const letter='AT'+k.replace(/[-_.]/g,'')
      assert.ok(search.find(letter).some(x=>x.id===id),letter)
    }
  }
}
console.log('Checked',items.length,'native IDs and URLs plus',aliases,'alternate contest IDs')
