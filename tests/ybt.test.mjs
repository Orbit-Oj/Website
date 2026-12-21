import test from 'node:test'
import assert from 'node:assert/strict'
import {applyRequest,empty,linksFor,normalize,request,resultLink,validHandle} from '../lib/core.mjs'
import {fetchRows} from '../lib/sources.mjs'

const roster={members:[
  {id:'1',login:'admin',role:'admin',links:{}},
  {id:'2',login:'alice',role:'member',links:{}},
  {id:'3',login:'bob',role:'member',links:{cf:'oldlink'}},
  {id:'4',login:'owner',role:'owner',links:{ybt:'Uid88888'}}
]}
const timestamp='2026-12-19T08:00:00+08:00'
const fixture={rid:'50123456',task:'1006',result:'通过',language:'G++14',time:timestamp,score:100}
const failFetch=()=>assert.fail('YBT must never fetch upstream')
const run=(actor, op, p, state=empty('Submissions'), extra={})=>
  applyRequest({scope:'Submissions',roster,state,actor,req:request(op,p),now:'2026-12-19T00:15:00.000Z',fetchRows:failFetch,...extra})
const approved=async(uid='123456', actor='2')=>{
  const pending=await run(actor,'bind',{oj:'ybt',handle:uid})
  const ticket=pending.state.bindings[actor+':ybt'].id
  return (await run('1','review',{ticket,accept:true,ownershipConfirmed:true},pending.state)).state
}

test('canonicalize positive numeric YBT IDs; reject alternate origins',()=>{
  for(const value of ['918115','Uid918115','uID918115',' Uid918115 ']) assert.equal(validHandle('ybt',value),'Uid918115')
  for(const value of ['Uid0','Uid00123','123 456','Uid-7','Uid123?name=99','https://ybt.ssoier.cn/userinfo.php?name=Uid123','Uid١٢٣','uid1234567890123456',1]) assert.throws(()=>validHandle('ybt',value))
  assert.equal(validHandle('cf','user.1'),'user.1')
  assert.equal(validHandle('at','user_1'),'user_1')
  assert.equal(validHandle('lg','12345'),'12345')
})

test('YBT requires explicit ownership review; old reviews and legacy links are safe',async()=>{
  const pending=(await run('2','bind',{oj:'ybt',handle:'123456'})).state
  const ticket=pending.bindings['2:ybt'].id
  assert.equal(linksFor(roster.members[1],pending).ybt,null)
  await assert.rejects(run('3','review',{ticket,accept:true,ownershipConfirmed:true},pending),/无权审核/)
  await assert.rejects(run('1','review',{ticket,accept:true},pending),/核验/)
  const ok=await run('1','review',{ticket,accept:true,ownershipConfirmed:true},pending)
  assert.equal(linksFor(roster.members[1],ok.state).ybt,'Uid123456')
  assert.equal(linksFor(roster.members[3],ok.state).ybt,undefined)
  assert.equal(linksFor(roster.members[1],{bindings:{'2:ybt':{status:'approved',handle:'Uid123456'}}}).ybt,null)
  const cf=(await run('2','bind',{oj:'cf',handle:'legacy-ok'})).state
  const legacyTicket=cf.bindings['2:cf'].id
  const unchanged=await run('1','review',{ticket:legacyTicket,accept:true},cf)
  assert.equal(linksFor(roster.members[1],unchanged.state).cf,'legacy-ok')
})

test('YBT UID cannot be approved for two members; admin cannot self-review',async()=>{
  let state=(await run('2','bind',{oj:'ybt',handle:'123456'})).state
  state=(await run('3','bind',{oj:'ybt',handle:'uid123456'},state)).state
  const first=state.bindings['2:ybt'].id, second=state.bindings['3:ybt'].id
  state=(await run('1','review',{ticket:first,accept:true,ownershipConfirmed:true},state)).state
  await assert.rejects(run('1','review',{ticket:second,accept:true,ownershipConfirmed:true},state),/已绑定/)
  const self=(await run('1','bind',{oj:'ybt',handle:'1234567'})).state
  const ticket=self.bindings['1:ybt'].id
  await assert.rejects(run('1','review',{ticket,accept:true,ownershipConfirmed:true},self),/不能自审/)
})

test('only elevated actors import YBT files for an active invited binding',async()=>{
  const state=await approved()
  const payload={oj:'ybt',handle:'123456',rows:[fixture]}
  await assert.rejects(run('2','import',payload,state),/仅管理员/)
  await assert.rejects(run('9','import',payload,state),/尚未受邀/)
  await assert.rejects(run('1','import',{...payload,handle:'Uid88888'},state),/尚未唯一绑定/)
  await assert.rejects(run('1','import',{...payload,handle:'Uid99999'},state),/尚未唯一绑定/)
  const corrupt=structuredClone(state)
  corrupt.bindings['3:ybt']={...corrupt.bindings['2:ybt'],by:'3'}
  await assert.rejects(run('1','import',payload,corrupt),/尚未唯一绑定/)
  const ok=await run('1','import',payload,state)
  const row=ok.state.records['ybt-50123456']
  assert.equal(row.task,'YBT1006')
  assert.equal(row.handle,'Uid123456')
  assert.equal(row.result,'AC')
  assert.equal(row.time,'2026-12-19T00:00:00.000Z')
  assert.equal(row.url,null)
  assert.equal(row.visibility,'unknown')
  assert.equal(row.origin,'file')
  assert.equal(row.source,undefined)
  assert(Object.keys(ok.files).every(path=>!path.startsWith('code/')))
  const ticket=state.bindings['2:ybt'].id
  const revoked=(await run('2','unlink',{oj:'ybt',ticket},ok.state)).state
  assert.equal(linksFor(roster.members[1],revoked).ybt,null)
  assert(revoked.records['ybt-50123456'])
  await assert.rejects(run('1','import',payload,revoked),/尚未唯一绑定/)
})

test('YBT sync/retrieval fail closed in both core and network dispatcher',async()=>{
  const state=await approved()
  const original=structuredClone(state)
  await assert.rejects(run('2','sync',{oj:'ybt'},state),/^Error: 一本通只支持本人公开记录同步或管理员授权文件导入$/)
  await assert.rejects(run('1','import',{oj:'ybt',handle:'123456'},state),/^Error: 一本通只支持本人公开记录同步或管理员授权文件导入$/)
  await assert.rejects(run('1','import',{oj:'ybt',handle:'123456',rows:[]},state),/^Error: 一本通只支持本人公开记录同步或管理员授权文件导入$/)
  await assert.rejects(run('2','sync',{oj:'ybt'},state,{allowYbtSync:true}),/只支持本人公开记录同步/)
  assert.deepEqual(state,original)
  await assert.rejects(fetchRows('ybt','Uid123456',0,failFetch),/不支持自动查询/)
  await assert.rejects(run('2','bind',{oj:'ybt',handle:'999999'},state,{scope:'Mail',state:empty('Mail')}))
})

test('reject non-native identifiers, ambiguous times, links, source, and claimed visibility',()=>{
  for(const fields of [
    {task:'P1006'},{task:'http://localhost/'},{task:'YBT1006.5'},{task:'01006'},
    {rid:'0'},{rid:9007199254740992},{rid:'1e5'},{rid:'50123456?x=1'},
    {code:'int main(){}'},{source:'secret'},{url:'https://wrong.example/'},{visibility:'group'},
    {contest:'contest'},{time:'2026-12-19 08:00:00'},{time:'2026-02-31T08:00:00+08:00'},
    {time:'2026-12-19T08:00:00+14:20'},{score:101},{score:-1},{score:'100'},
  ])assert.throws(()=>normalize('ybt','Uid123456',{...fixture,...fields}),JSON.stringify(fields))
  const a=normalize('ybt','123456',{...fixture,rid:12,task:'ybt1006',result:'Accepted',time:'2026-12-19T00:00:00Z'})
  assert.equal(a.key,'ybt-12')
  assert.equal(a.task,'YBT1006')
  assert.equal(a.result,'AC')
  assert.equal(normalize('ybt','123456',{...fixture,result:'未通过',score:40}).result,'未通过')
  assert.equal(normalize('ybt','123456',{...fixture,result:'编译错误',score:0}).result,'CE')
  assert.equal(resultLink('ybt','',12),null)
  const cf=normalize('cf','handle',{...fixture,contest:'4',task:'CF4A'})
  assert.equal(cf.url,'https://codeforces.com/contest/4/submission/50123456')
  assert.equal(resultLink('at','abc350',12),'https://atcoder.jp/contests/abc350/submissions/12')
  assert.equal(resultLink('lg','',12),'https://www.luogu.com.cn/record/12')
})


test('own imports cannot overwrite existing records or choose another handle',async()=>{
  let state=await approved()
  const a=await run('2','ownImport',{oj:'ybt',rows:[fixture]},state)
  assert.equal(a.state.records['ybt-'+fixture.rid].origin,'self-file')
  assert.equal(a.state.records['ybt-'+fixture.rid].handle,'Uid123456')
  const b=await run('2','ownImport',{oj:'ybt',rows:[{...fixture,result:'WA',score:0}]},a.state)
  assert.deepEqual(b.state.records,a.state.records)
  await assert.rejects(run('3','ownImport',{oj:'ybt',rows:[fixture]},state))
  await assert.rejects(run('2','ownImport',{oj:'ybt',handle:'Uid999',rows:[fixture]},state))
})

test('only an identical, still-current binding review can be receipted again',async()=>{
  const pending=(await run('2','bind',{oj:'ybt',handle:'123456'})).state
  const ticket=pending.bindings['2:ybt'].id
  const payload={ticket,accept:true,ownershipConfirmed:true}
  const original=request('review',payload)
  const done=await run('1','review',payload,pending,{req:original})
  const repeat=await run('1','review',payload,done.state,{now:'2026-12-19T00:16:00.000Z'})
  assert.equal(repeat.summary,'绑定已通过')
  assert.deepEqual(repeat.state.bindings,done.state.bindings)
  const receiptId=Object.keys(repeat.state.done).find(id=>!done.state.done[id])
  assert.ok(receiptId)
  assert.equal(repeat.state.done[receiptId].summary,'绑定已通过')
  assert.equal(JSON.parse(repeat.files['audit/'+receiptId+'.json']).actor,'1')
  assert.deepEqual(await run('1','review',payload,repeat.state,{req:original}),{duplicate:true,summary:'绑定已通过'})
  await assert.rejects(run('1','review',{ticket,accept:false},repeat.state),/已处理/)
  await assert.rejects(run('4','review',payload,repeat.state),/已处理/)
  await assert.rejects(run('1','review',{ticket,accept:true},repeat.state),/核验/)
  await assert.rejects(run('3','review',payload,repeat.state),/无权审核/)
  const demoted={members:roster.members.map(m=>m.id==='1'?{...m,role:'member'}:m)}
  await assert.rejects(run('1','review',payload,repeat.state,{roster:demoted}),/无权审核/)
  const noApplicant={members:roster.members.filter(m=>m.id!=='2')}
  await assert.rejects(run('1','review',payload,repeat.state,{roster:noApplicant}),/尚未受邀/)
  const badOwnership=structuredClone(repeat.state)
  delete badOwnership.bindings['2:ybt'].ownershipVerified
  await assert.rejects(run('1','review',payload,badOwnership),/核验/)
  const revoked=(await run('2','unlink',{oj:'ybt',ticket},repeat.state)).state
  await assert.rejects(run('1','review',payload,revoked),/已处理/)
  // Same request ID retrieves the immutable prior receipt but cannot rewrite revoked state.
  assert.deepEqual(await run('1','review',payload,revoked,{req:original}),{duplicate:true,summary:'绑定已通过'})
  assert.equal(linksFor(roster.members[1],revoked).ybt,null)
  const newPending=(await run('2','bind',{oj:'ybt',handle:'123456'},revoked)).state
  await assert.rejects(run('1','review',payload,newPending),/已处理/)
  const rejected=await run('1','review',{ticket,accept:false},pending)
  const rejectedRetry=await run('1','review',{ticket,accept:false},rejected.state)
  assert.equal(rejectedRetry.summary,'绑定已驳回')
  assert.deepEqual(rejectedRetry.state.bindings,rejected.state.bindings)
  await assert.rejects(run('1','review',payload,rejectedRetry.state),/已处理/)
})
