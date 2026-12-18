import test from 'node:test'
import assert from 'node:assert/strict'
import {empty,request,packet,applyRequest,inboxEntry,uuid} from '../lib/core.mjs'
import {makeMailbox,unlock,seal,openLetter} from '../lib/mail.mjs'
import {parseEvent} from '../lib/worker.mjs'
import {fetchRows} from '../lib/sources.mjs'
const roster={members:['owner','admin','member','member'].map((role,i)=>({role,id:String(i+1),login:'u'+(i+1),links:{cf:'tourist'}}))}
const apply=(actor,req,state=empty('Submissions'),scope='Submissions',get=()=>{throw Error('no network')})=>
  applyRequest({scope,roster,state,actor,req,now:'2026-01-01T00:00:00Z',fetchRows:get})
const create=request('record',{task:'CF4A',language:'C++17',code:'int main(){}'})
const key='orbit-'+create.id
test('identity comes from a new private issue only',()=>{
  const repo='Orbit-Oj/Mail',e={repository:{private:true,full_name:repo},action:'opened',issue:{number:4,title:'[Orbit] request v1',body:packet(create),user:{id:3}},sender:{id:3,type:'User'}}
  assert.deepEqual(parseEvent(e,repo),{actor:'3',scope:'Mail',req:create})
  for(const delta of [{action:'edited'},{sender:{id:1,type:'User'}},{repository:{private:false,full_name:repo}}])assert.throws(()=>parseEvent({...e,...delta},repo))
})
test('uninvited, role spoof and forged verdict fail',async()=>{
  await assert.rejects(apply('5',create))
  await assert.rejects(apply('3',{...create,actor:'1'}))
  await assert.rejects(apply('3',request('record',{...create.p,result:'AC'})))
})
test('submission owner cannot edit even their own record, staff can and conflicts fail',async()=>{
  const {state}=await apply('3',create)
  const fix=request('edit',{key,rev:1,note:'核对结果',result:'AC'})
  await assert.rejects(apply('3',fix,state))
  for(const user of ['1','2']){
    const next=await apply(user,fix,state)
    assert.equal(next.state.records[key].result,'AC')
    assert.equal(next.state.records[key].correctedBy,user)
    await assert.rejects(apply(user,{...fix,id:uuid()},next.state))
  }
  assert.equal((await apply('3',create,state)).duplicate,true)
  await assert.rejects(apply('4',create,state))
})
test('only staff can import another handle, history never accepts hidden source',async()=>{
  const p={oj:'lg',handle:'123',rows:[{rid:'1224',task:'P1000',time:'2026-01-02T03:04:05Z',language:'C++',result:'AC',visibility:'hidden'}]}
  const req=request('import',p)
  await assert.rejects(apply('3',req))
  for(const actor of ['1','2']){
    let {state}=await apply(actor,req)
    assert.equal(state.records['lg-1224'].visibility,'hidden')
    assert.equal(state.records['lg-1224'].url,'https://www.luogu.com.cn/record/1224')
    const fix=await apply(actor,request('edit',{key:'lg-1224',result:'WA',note:'重测',rev:1}),state)
    state=(await apply(actor,request('import',p),fix.state)).state
    assert.equal(state.records['lg-1224'].result,'WA')
    assert.equal(Object.keys(state.records).length,1)
  }
  await assert.rejects(apply('1',request('import',{...p,rows:[{...p.rows[0],source:'oops'}]})))
  await assert.rejects(apply('3',request('sync',{oj:'cf',handle:'u1'})))
})
test('public adapters verify authors and do not request credentials',async()=>{
  const cf=await fetchRows('cf','tourist',0,async(url,o)=>{
    assert.equal(url.host,'codeforces.com');assert.equal(o.headers,undefined)
    return Response.json({result:['tourist','other'].map(handle=>({author:{members:[{handle}]},id:12,contestId:4,problem:{index:'A'},verdict:'OK',creationTimeSeconds:123,programmingLanguage:'C++'}))})
  })
  const at=await fetchRows('at','me',0,async()=>Response.json([{user_id:'me',id:10,problem_id:'abc_a',contest_id:'abc',epoch_second:123,language:'C++',result:'AC'}]))
  assert.equal(cf.rows.length,1);assert.equal(at.rows[0].task,'abc_a')
  const {state}=await apply('3',request('sync',{oj:'cf'}),empty('Submissions'),'Submissions',async()=>cf)
  assert.equal(state.records['cf-12'].result,'AC')
})
test('encrypted DM, group, read receipts, backup and tamper rejection',async()=>{
  const pass='a long test-only sentence'
  let s=empty('Mail');const priv={}
  const run=async(actor,req)=>{const r=await apply(actor,req,s,'Mail');s=r.state;return r.files}
  for(const {id} of roster.members){
    const bundle=await makeMailbox(id,pass)
    priv[id]=await unlock(JSON.parse(JSON.stringify(bundle)),id,pass,bundle.pub)
    if(id==='1')await assert.rejects(unlock(bundle,id,pass+'!',bundle.pub))
    await run(id,request('key',{pub:bundle.pub}))
  }
  await assert.rejects(run('1',request('key',{pub:s.keys['2']})))
  for(const group of [['3','4'],['1','3','4']]){
    const req=await seal(s.keys,'3',group,'私密的测试内容',null,'算法小组')
    const files=await run('3',req),name=req.p.thread
    assert(!JSON.stringify(files).includes('私密的测试内容'))
    const msg=s.threads[name].messages[0], box=JSON.parse(files['mail/letters/'+msg.id+'.json'])
    for(const uid of group)assert.equal((await openLetter(priv[uid],uid,name,group,msg,box)).text,'私密的测试内容')
    await assert.rejects(openLetter(priv['2'],'2',name,group,msg,box))
    await assert.rejects(openLetter(priv['2'],'4',name,group,msg,box))
    await assert.rejects(openLetter(priv['4'],'4',name,group,{...msg,by:'2'},box))
    const read=request('read',{thread:name,seq:1})
    await assert.rejects(run('2',read));await assert.rejects(run('4',request('read',{thread:name,seq:2})))
    assert.equal(inboxEntry(s.threads[name],'4'),1)
    await run('4',read)
    assert.equal(inboxEntry(s.threads[name],'4'),0)
    await assert.rejects(run('2',await seal(s.keys,'2',['3','4'],'test',name)))
  }
})
