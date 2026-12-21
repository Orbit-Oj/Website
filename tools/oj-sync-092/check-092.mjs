import vm from 'node:vm'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {readResults} from './helper-092/manual.mjs'
const location=new URL('https://orbit-oj-auth-lab.pages.dev/app?fresh=1')
const listeners={message:[],click:[]},out=[],sent=[]
const window={addEventListener:(name,f)=>listeners[name].push(f),postMessage:data=>out.push(data)}
const manifest=JSON.parse(fs.readFileSync('helper-092/manifest.json'))
assert.equal(manifest.version,'0.9.2')
assert.equal(manifest.name,'Orbit OJ Helper')
assert.deepEqual(manifest.permissions,['storage'])
const sender={url:location.href,tab:{windowId:1},frameId:0,id:'fixture'}
const chrome=globalThis.chrome={runtime:{getManifest:()=>manifest,id:sender.id,onMessage:{addListener(){}},async sendMessage(m){
 sent.push(m)
 if(m.type==='manualRead')return readResults(m,sender)
 return {ok:true}
}},tabs:{
 query:async({url})=>[{id:1,status:'complete',url:'https://ybt.ssoier.cn/'+(url.includes('userinfo')?'userinfo.php?name=Uid123':'status.php?showname=test')}],
 sendMessage:async(id,m)=>m.type==='manualSolved'?{ok:true,passed:['YBT123','YBT123']}:{ok:true,rows:[]}
}}
vm.runInNewContext(fs.readFileSync('helper-092/bridge.js','utf8'),{window,top:window,chrome,location})
const msg=async (type='ORBIT_OJ_YBT_RESULTS',data={},origin=location.origin)=>{
 for(const f of listeners.message)await f({source:window,origin,data:{type,nonce:crypto.randomUUID(),handle:'Uid123',username:'test',...data}})
}
const click=(kind,isTrusted=true)=>listeners.click.forEach(f=>f({isTrusted,target:{closest:s=>s.includes('ybt')?{dataset:{orbitYbtResults:kind}}:null}}))
await msg('ORBIT_OJ_HELPER_PROBE')
assert.equal(out.length,1);assert.deepEqual([...out[0].capabilities],['ybtVisible','ybtHistory'])
await msg()
click('status',false);await msg()
click('status');await msg(undefined,{kind:'solved'})
await msg(undefined,{action:'start'})
await msg(undefined,{},'https://example.test')
assert.equal(sent.length,0)
await msg()
assert.equal(out.at(-1).answer.pages,1)
await msg();assert.equal(sent.length,1)
click('solved');await msg(undefined,{kind:'solved'})
assert.deepEqual(out.at(-1).answer.passed,['YBT123'])
click('');await msg(undefined,{action:'start',cursor:0})
assert.equal(sent.at(-1).type,'manualRead');assert.equal(out[0].edition,'results-only')
console.log('PASS handshake, read status, solved deduplication, action routing, deny mismatch, deny replay, trusted click and same origin')
