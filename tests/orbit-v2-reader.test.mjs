import test from 'node:test'
import assert from 'node:assert/strict'
import {gzipSync} from 'node:zlib'
import {hash} from '../lib/core.mjs'
import {createOrbitV2Reader} from '../lib/orbit-v2.mjs'

const pageUrl='https://test-oj.example/workbench/'
const archive='catalog/lg-1.json.gz'
const user={id:'123',login:'tester',role:'member'}
const sample={id:'P1001',oj:'lg',title:'Fixture only',level:'入门',tags:[]}
const json=value=>Response.json(value)

test('OAuth read adapter is disabled by default, rejects insecure activation, and has no GitHub route or credential parameter',()=>{
  let called=false
  const fetchImpl=()=>{called=true;assert.fail('never fetch when disabled')}
  assert.equal(createOrbitV2Reader({pageUrl,fetchImpl}),null)
  assert.equal(createOrbitV2Reader({enabled:false,pageUrl:'http://localhost/',fetchImpl}),null)
  for(const unsafe of ['http://test-oj.example/','file:///index.html','https://user:test@host.test/'])
    assert.throws(()=>createOrbitV2Reader({enabled:true,pageUrl:unsafe,fetchImpl}))
  assert.equal(called,false)
})

test('loads matching OAuth member profile, gzip catalog and sanitized records, without private Mail or Authorization',async()=>{
  const deployed=new URL(pageUrl)
  const submission={id:'deaddead-aaaa-4aaa-aaaa-aaaaaaaaaaaa',op:'record',p:{task:'P1001',language:'C++17',code:'fixture'}}
  const seen=[],zip=gzipSync(JSON.stringify([sample]))
  const manifest={version:2,count:1,items:[],parts:[{file:archive,count:1,sha256:await hash(zip)}]}
  const reader=createOrbitV2Reader({enabled:true,pageUrl,fetchImpl:async(url,options)=>{
    assert.equal(url.origin,deployed.origin)
    assert.equal(url.search,'')
    assert.equal(options.credentials,'same-origin')
    assert.equal(options.redirect,'error')
    assert.equal(options.referrerPolicy,'no-referrer')
    assert.ok(!new Headers(options.headers).has('Authorization'))
    seen.push([options.method,url.pathname])
    if(url.pathname==='/api/me')return json({login:user.login,role:user.role,submissionsWrite:true})
    if(url.pathname==='/api/oj/profile')return json({me:{...user,links:{lg:'1234'},token:'must not propagate'},roster:{members:[{...user,token:'must not propagate'}]}})
    if(url.pathname==='/api/oj/catalog')return json(manifest)
    if(url.pathname==='/api/oj/catalog-file/'+archive)return new Response(zip)
    if(url.pathname==='/api/oj/records')return json({records:{'lg-22':{task:'P1001',result:'AC',source:'code/private.txt',code:'never transport code'}},done:{hidden:'not supported'},practice:{}})
    if(url.pathname==='/api/oj/submissions'){
      assert.equal(options.method,'POST')
      assert.equal(new Headers(options.headers).get('Content-Type'),'application/json')
      assert.deepEqual(JSON.parse(options.body),submission)
      return json({summary:'代码已归档'})
    }
    if(url.pathname==='/auth/logout')return new Response(null,{status:204})
    assert.fail('Unexpected endpoint '+url)
  }})
  assert.equal(reader.authStart,'https://test-oj.example/auth/start')
  const view=await reader.load()
  assert.deepEqual(view.me,{...user,links:{lg:'1234'}})
  assert.deepEqual(view.roster.members,[user])
  assert.deepEqual(view.bank.items,[sample])
  assert.deepEqual(view.records.records,{'lg-22':{task:'P1001',result:'AC'}})
  assert.deepEqual(view.records.done,{})
  assert.equal(view.mailAccess,false)
  assert.deepEqual(view.mail.keys,{})
  assert.deepEqual(view.capabilities,{submissionsWrite:true})
  assert.equal(seen[0][1],'/api/oj/profile')
  assert.deepEqual(seen.map(([method,path])=>[method,path]).sort(),[
    ['GET','/api/me'],['GET','/api/oj/catalog'],['GET','/api/oj/catalog-file/'+archive],['GET','/api/oj/profile'],['GET','/api/oj/records']
  ].sort())
  assert.equal(await reader.submit(submission),'代码已归档')
  await assert.rejects(reader.submit({...submission,op:'send'}),/不支持/)
  assert.deepEqual(seen.at(-1),['POST','/api/oj/submissions'])
  await reader.logout()
  assert.deepEqual(seen.at(-1),['POST','/auth/logout'])
})

test('refuses arbitrary catalog file paths and stops reads on denied or inconsistent membership',async()=>{
  const seen=[]
  const reader=createOrbitV2Reader({enabled:true,pageUrl,fetchImpl:async url=>{
    seen.push(url.pathname)
    return new Response(null,{status:401})
  }})
  for(const path of ['https://evil.example/','//evil.example/x','../catalog/lg-1.json.gz','catalog/lg-1.json.gz?x=1',
    'code/anything.txt','mail/letters/1.json','problems/old-p1001.json','catalog/text/lg-Ff.json.gz','catalog/lg-1.json.gz\n'])
    assert.throws(()=>reader.catalogFile(path))
  assert.deepEqual(seen,[])
  await assert.rejects(reader.load(),{status:401})
  assert.deepEqual(seen,['/api/oj/profile'])
  const mismatch=createOrbitV2Reader({enabled:true,pageUrl,fetchImpl:async()=>json({me:user,roster:{members:[{...user,role:'admin'}]}})})
  await assert.rejects(mismatch.load(),/身份/)
})

test('workspace resolves before catalog and private mail, and keeps catalog errors out of sign-in', async()=>{
  const seen=[]
  const reader=createOrbitV2Reader({enabled:true,pageUrl,fetchImpl:async url=>{
    seen.push(url.pathname)
    if(url.pathname==='/api/oj/profile')return json({me:user,roster:{members:[user]}})
    if(url.pathname==='/api/oj/records')return json({records:{}})
    if(url.pathname==='/api/me')return json({login:user.login,role:user.role,submissionsWrite:true,mailPreview:true})
    if(url.pathname==='/api/oj/catalog')return new Response(null,{status:503})
    if(url.pathname==='/api/oj/mail')return json({keys:{},threads:{},done:{}})
    assert.fail('Unexpected endpoint '+url)
  }})
  const workspace=await reader.loadWorkspace()
  assert.equal(workspace.me.id,user.id)
  assert.equal(workspace.mailAccess,false)
  assert.deepEqual(seen.sort(),['/api/me','/api/oj/profile','/api/oj/records'])
  await assert.rejects(reader.loadCatalog(),{status:503})
  assert.deepEqual(await reader.loadWorkspaceMail(workspace),{keys:{},threads:{},done:{}})
})

test('uses validated inline profile capabilities without a second identity request',async()=>{
  const seen=[]
  const reader=createOrbitV2Reader({enabled:true,pageUrl:'https://test-oj.example/app',fetchImpl:async url=>{
    seen.push(url.pathname)
    if(url.pathname==='/api/oj/profile')return json({me:user,roster:{members:[user]},capabilities:{
      submissionsWrite:true,mailPreview:true,atResults:'true',enrollmentAdmin:true,ignored:'secret'
    }})
    if(url.pathname==='/api/oj/records')return json({records:{}})
    assert.fail('Unexpected endpoint '+url)
  }})
  const workspace=await reader.loadWorkspace()
  assert.deepEqual(workspace.capabilities,{submissionsWrite:true,mailPreview:true})
  assert.deepEqual(seen,['/api/oj/profile','/api/oj/records'])
})

test('tickets use only the current OAuth origin and reject records outside member scope',async()=>{
  const id='12345678-1234-4234-8234-123456789abc',event={id,by:user.id,login:user.login,kind:'create',text:'test',status:null,at:100}
  const row={id,author:user.id,login:user.login,title:'Help',category:'question',status:'open',revision:1,createdAt:100,updatedAt:100}
  let wrong=false
  const reader=createOrbitV2Reader({enabled:true,pageUrl:'https://test-oj.example/app',fetchImpl:async(url,opts)=>{
    assert.equal(url.origin,'https://test-oj.example');assert.equal(opts.credentials,'same-origin');assert.equal(opts.cache,'no-store')
    assert.ok(!new Headers(opts.headers).has('Authorization'))
    if(url.pathname==='/api/oj/profile')return json({me:user,roster:{members:[user]},capabilities:{tickets:true}})
    assert.equal(url.pathname,'/api/oj/tickets')
    if(opts.method==='POST'){const v=JSON.parse(opts.body);return json({id:v.id,ticket:id})}
    const ticket={...row,author:wrong?'999':user.id}
    return json(url.search?{ticket,events:[event],canManage:false,canPost:true}:{items:[ticket],nextOffset:null,canManage:false,canPost:true})
  }})
  assert.equal((await reader.profile()).capabilities.tickets,true)
  assert.equal((await reader.ticketList(user.id)).items[0].id,id)
  assert.equal((await reader.ticketDetail(id,user.id)).events[0].text,'test')
  assert.equal((await reader.ticketWrite({id,op:'create',title:'Help',category:'question',text:'test'})).ticket,id)
  wrong=true
  await assert.rejects(()=>reader.ticketList(user.id),/工单数据格式无效/)
  await assert.rejects(()=>reader.ticketDetail(id,user.id),/工单数据格式无效/)
})
