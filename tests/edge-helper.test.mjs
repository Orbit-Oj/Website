import assert from 'node:assert/strict'
import {test} from 'node:test'
import {mkdtemp,readFile,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {inflateRawSync} from 'node:zlib'
import vm from 'node:vm'
import {edgeHelperStoreURL} from '../tools/edge-helper-listing.mjs'
import {buildEdgeHelper} from '../tools/edge-helper.mjs'
import {buildHelperPackage} from '../auth-v2/helper-package.mjs'

const good='https://microsoftedge.microsoft.com/addons/detail/orbit-oj-helper/'+('a'.repeat(32))
test('only a fixed HTTPS Edge Add-ons detail URL is accepted',()=>{
  assert.equal(edgeHelperStoreURL(), '')
  assert.equal(edgeHelperStoreURL(good),good)
  for(const bad of [good+'?redirect=1',good+'#test',good.replace('https','http'),good.replace('com','com.evil.test'),good.replace('.com/','.com:444/'),good.replace('/addons/','/store/'),good.replace('https://','https://p@'),'/addons/detail/'+('a'.repeat(32))]){
    assert.throws(()=>edgeHelperStoreURL(bad))
  }
})
function entries(zip){
  const out=new Map()
  let offset=0
  while(zip.readUInt32LE(offset)===0x04034b50){
    const n=zip.readUInt16LE(offset+26),size=zip.readUInt32LE(offset+18)
    const start=offset+30+n
    const name=zip.subarray(offset+30,start).toString()
    out.set(name,inflateRawSync(zip.subarray(start,start+size)))
    offset=start+size
  }
  return out
}
test('Edge and legacy artifacts are distinct and deterministic; only Edge strips vault/access',async()=>{
  const path=await mkdtemp(join(tmpdir(),'orbit-edge-test-'))
  try{
    const edgeZip=await buildEdgeHelper(join(path,'edge.zip'))
    const zip=await buildHelperPackage(join(path,'ordinary.zip'))
    assert.deepEqual(edgeZip,await buildEdgeHelper(join(path,'edge2.zip')))
    const edge=entries(edgeZip), normal=entries(zip)
    const m=JSON.parse(edge.get('manifest.json'))
    assert.equal(m.version,'0.9.0')
    assert.deepEqual(m.permissions,['storage','tabs'])
    assert.equal(normal.has('vault-service.mjs'),true)
    assert.ok(JSON.parse(normal.get('manifest.json')).permissions.includes('scripting'))
    assert.equal(edge.size,11)
    assert.equal(edge.has('luogu.js'),false)
    assert.equal(normal.has('luogu.js'),true)
    assert.ok(!m.host_permissions.some(host=>host.includes('luogu')))
    assert.ok(!m.content_scripts.some(s=>s.matches.some(host=>host.includes('luogu'))))
    assert.ok(edge.get('popup.html').includes('https://orbit-oj-auth-lab.pages.dev/helper-edge-privacy.html'))
    assert.ok(![...edge.keys()].some(s=>s.includes('vault')))
    for(const n of [16,32,48,128]){
      const icon=edge.get(m.icons[n])
      assert.equal(icon.readUInt32BE(16),n);assert.equal(icon.readUInt32BE(20),n)
    }
    assert.ok(!edge.get('background.js').includes('vault-service'))
    assert.ok(!edge.get('popup.html').includes('type="password"'))
    for(const suffix of ['REQUEST','CONTROL','YBT_RESULTS']){
      assert.ok(edge.get('bridge.js').includes('ORBIT_OJ_EDGE_STORE_'+suffix))
      assert.ok(!edge.get('bridge.js').includes('ORBIT_OJ_'+suffix))
      assert.ok(normal.get('bridge.js').includes('ORBIT_OJ_'+suffix))
    }
  }finally{await rm(path,{recursive:true,force:true})}
})
test('real frontend request selects Edge-only channel or blocks when two Helpers answer',async()=>{
  const app=await readFile(new URL('../app/remote.mjs',import.meta.url),'utf8')
  const probe=app.slice(app.indexOf('const helperVersionPattern='),app.indexOf('async function configureOrbitHelper'))
  const request=app.slice(app.indexOf('async function assistantRequest('),app.indexOf('async function assistantControl('))
  const origin='https://orbit-oj-auth-lab.pages.dev'
  const listeners=new Set()
  const posted=[]
  let replies=[]
  const w={
    addEventListener:(_,fn)=>listeners.add(fn),removeEventListener:(_,fn)=>listeners.delete(fn),
    postMessage(data,target){
      posted.push(data.type); assert.equal(target,origin)
      const deliver=d=>{for(const fn of [...listeners])fn({source:w,origin,data:d})}
      if(data.type==='ORBIT_OJ_HELPER_PROBE'){
        for(const info of replies)queueMicrotask(()=>deliver({type:'ORBIT_OJ_HELPER_INFO',nonce:data.nonce,protocol:1,...info}))
      }else{
        queueMicrotask(()=>deliver({type:'ORBIT_OJ_REPLY',nonce:data.nonce,answer:{ok:true}}))
      }
    }
  }
  const context=vm.createContext({window:w,location:{origin},uuid:()=>crypto.randomUUID(),setTimeout,clearTimeout})
  vm.runInContext(probe+request,context)
  replies=[{edition:'edge-store',version:'0.8.1'}]
  assert.equal((await context.assistantRequest('ORBIT_OJ_REQUEST',{},200)).ok,true)
  assert.ok(posted.includes('ORBIT_OJ_EDGE_STORE_REQUEST'))
  assert.ok(!posted.includes('ORBIT_OJ_REQUEST'))
  posted.length=0
  replies.push({version:'0.8.0'})
  await assert.rejects(context.assistantRequest('ORBIT_OJ_REQUEST',{},200),/多个助手/)
  await assert.rejects(context.assistantRequest('ORBIT_OJ_YBT_RESULTS',{},200),/多个助手/)
  assert.deepEqual(posted,['ORBIT_OJ_HELPER_PROBE','ORBIT_OJ_HELPER_PROBE'])
  posted.length=0
  replies=[{version:'0.8.0'}]
  assert.equal((await context.assistantRequest('ORBIT_OJ_YBT_RESULTS',{},200)).ok,true)
  assert.ok(posted.includes('ORBIT_OJ_YBT_RESULTS'))
  posted.length=0
  let authorized=true
  const attempt=context.assistantRequest('ORBIT_OJ_REQUEST',{job:{code:'fixture'}},200,()=>authorized)
  authorized=false
  await assert.rejects(attempt,/操作已变化/)
  assert.deepEqual(posted,['ORBIT_OJ_HELPER_PROBE'])
})
