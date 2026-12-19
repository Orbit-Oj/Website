import test from 'node:test'
import assert from 'node:assert/strict'
import {OWNER,REG_TITLE,REG_BODY,ROLE_TITLE,parseIssue,checkRoster,handleRequest,changeMembers,finishSync,drain,getAppApi} from '../tools/registration.mjs'
const base=()=>({version:1,members:[{id:OWNER,login:'mazijun123',role:'owner',links:{}}]})
const issue=(id=42,title=REG_TITLE,body=REG_BODY)=>({state:'open',number:1,title,body,user:{type:'User',id,login:String(id)===OWNER?'mazijun123':'user'+id}})
function fake(){
  const lists={Users:base(),Mail:base(),Submissions:base()},writes=[],invites=[],memberships={},teams={}
  memberships.mazijun123={state:'active',role:'admin'}
  const api=async(path,{method='GET',body}={})=>{
    const roster=/^\/repos\/Orbit-Oj\/(Users|Mail|Submissions)\/contents\/members.json/.exec(path)
    if(roster){const name=roster[1];if(method==='PUT'){writes.push(name);lists[name]=JSON.parse(Buffer.from(body.content,'base64'));return {}}return {encoding:'base64',sha:'a'.repeat(40),content:Buffer.from(JSON.stringify(lists[name])).toString('base64')}}
    if(path.startsWith('/users/')){const login=path.split('/').at(-1);return {login,type:'User',id:login==='mazijun123'?Number(OWNER):Number(login.slice(4))}}
    if(path==='/orgs/Orbit-Oj/teams/orbit-members')return {id:99,slug:'orbit-members'}
    if(path.startsWith('/orgs/Orbit-Oj/memberships/'))return memberships[path.split('/').at(-1)]||null
    if(path==='/orgs/Orbit-Oj/invitations'){invites.push(body);memberships['user'+body.invitee_id]={state:'pending',role:'member'};return {id:456}}
    if(path.startsWith('/orgs/Orbit-Oj/teams/orbit-members/memberships/')){const login=path.split('/').at(-1);if(method==='PUT')teams[login]={state:'active',role:body.role};return teams[login]||null}
    throw Error('Unexpected mocked API route '+path)
  }
  return {api,lists,writes,invites,memberships,teams}
}
test('public registration trusts issue author only and blocks forged role/identity',()=>{
  assert.deepEqual(parseIssue(issue()),{op:'register',actor:'42',login:'user42'})
  for(const x of [issue(42,REG_TITLE,'{"role":"owner"}'),issue(42,ROLE_TITLE,'orbit.role.v1:42:admin'),issue(Number(OWNER),ROLE_TITLE,'orbit.role.v1:'+OWNER+':member'),{...issue(),pull_request:{}},{...issue(),user:{...issue().user,type:'Bot'}},{...issue(),state:'closed'}])assert.throws(()=>parseIssue(x))
  assert.throws(()=>checkRoster({version:1,members:[{id:'42',login:'user42',role:'owner',links:{}}]}))
})
test('open registration sends ordinary invitation, waits for acceptance, creates synchronized member',async()=>{
  const f=fake();assert.equal(await handleRequest(f.api,issue(),{open:false}),'disabled');assert.equal(f.invites.length,0)
  assert.equal(await handleRequest(f.api,issue()),'invited');assert.deepEqual(f.invites,[{invitee_id:42,role:'direct_member',team_ids:[99]}]);assert.equal(f.lists.Users.members.length,1)
  assert.equal(await handleRequest(f.api,issue()),'pending');assert.equal(f.invites.length,1)
  f.memberships.user42={state:'active',role:'member'}
  assert.equal(await handleRequest(f.api,issue()),'registered')
  for(const r of Object.values(f.lists))assert.deepEqual(r.members[1],{id:'42',login:'user42',role:'member',links:{}})
  assert.equal(f.teams.user42.role,'member')
  assert.equal(await handleRequest(f.api,issue()),'registered');assert.equal(f.lists.Users.members.length,2)
})
test('only the immutable owner may grant or revoke admin, no GitHub admin is granted',async()=>{
  const f=fake();f.memberships.user42={state:'active',role:'member'};await handleRequest(f.api,issue());
  const promote=issue(Number(OWNER),ROLE_TITLE,'orbit.role.v1:42:admin')
  await assert.rejects(handleRequest(f.api,issue(42,ROLE_TITLE,'orbit.role.v1:42:admin')))
  assert.equal(await handleRequest(f.api,promote),'role-updated')
  for(const r of Object.values(f.lists))assert.equal(r.members[1].role,'admin')
  assert.equal(await handleRequest(f.api,issue()),'registered');assert.equal(f.lists.Users.members[1].role,'admin')
  assert.equal(f.teams.user42.role,'member')
  assert.equal(await handleRequest(f.api,issue(Number(OWNER),ROLE_TITLE,'orbit.role.v1:42:member')),'role-updated')
  for(const r of Object.values(f.lists))assert.equal(r.members[1].role,'member')
})
test('a failed snapshot update is journaled and completed before another operation',async()=>{
  const f=fake();f.memberships.user42={state:'active',role:'member'};await handleRequest(f.api,issue())
  await changeMembers(f.api,rows=>rows.map(m=>m.id==='42'?{...m,role:'admin'}:m))
  let failed=false
  const unstable=async(path,options)=>{if(!failed&&path.includes('/Submissions/')&&options?.method==='PUT'){failed=true;throw Error('test interruption')}return f.api(path,options)}
  await assert.rejects(changeMembers(unstable,rows=>rows.map(m=>m.id==='42'?{...m,role:'member'}:m)))
  assert.equal(f.lists.Users.members[1].role,'admin');assert.equal(f.lists.Users.pendingMembers[1].role,'member');assert.equal(f.lists.Mail.members[1].role,'member')
  await finishSync(f.api);for(const r of Object.values(f.lists)){assert.equal(r.members[1].role,'member');assert.equal(r.pendingMembers,undefined)}
})
test('role requests fail if owner no longer owns organization',async()=>{
  const f=fake();f.memberships.user42={state:'active',role:'member'};await handleRequest(f.api,issue());f.memberships.mazijun123.role='member'
  await assert.rejects(handleRequest(f.api,issue(Number(OWNER),ROLE_TITLE,'orbit.role.v1:42:admin')))
  assert.equal(f.lists.Users.members[1].role,'member')
})
test('queue check mode does not invite; invalid public issue cannot block valid user',async()=>{
  const f=fake(),calls=[];const queue=async(path,opts)=>{if(path.includes('?state=open'))return [{...issue(42,ROLE_TITLE,'orbit.role.v1:42:admin'),number:1},{...issue(),number:2}];calls.push({path,opts});return {}}
  await drain(f.api,queue,{checkOnly:true});assert.equal(calls.length,0);assert.equal(f.invites.length,0)
  await drain(f.api,queue);assert.equal(f.invites.length,1);assert(calls.some(c=>c.path.endsWith('/1')&&c.opts.body.state==='closed'));assert(calls.some(c=>c.path.endsWith('/2/comments')))
})
test('workload federation requests an audience-bound short-lived installation token',async()=>{
  const calls=[];const fetcher=async(url,options)=>{calls.push({url:String(url),options});if(calls.length===1)return Response.json({value:'mock-oidc'});if(calls.length===2)return Response.json({account:{login:'Orbit-Oj'},id:123});if(calls.length===3)return Response.json({token:'mock-installation',permissions:{members:'write',single_file:'write'}});return Response.json({ok:true})}
  const api=await getAppApi('IvClient','https://token.example/oidc?x=y','runner',fetcher)
  assert.equal(new URL(calls[0].url).searchParams.get('audience'),'https://github.com/login/oauth');assert.equal(calls[1].options.headers.Authorization,'Bearer mock-oidc')
  assert.match(calls[2].url,/client_id=IvClient/);assert.deepEqual(JSON.parse(calls[2].options.body),{repositories:['Users','Mail','Submissions'],permissions:{members:'write',single_file:'write'}})
  await api('/orgs/Orbit-Oj/teams/orbit-members');assert.equal(calls[3].options.headers.Authorization,'Bearer mock-installation')
})

const patReq=(over={})=>({id:9,owner:{type:'User',id:42,login:'user42'},token_name:'Orbit-OJ',repository_selection:'selected',token_expired:false,created_at:'2026-12-19T00:00:00Z',token_expires_at:'2027-03-19T00:00:00Z',permissions:{repository:{contents:'read',issues:'write',metadata:'read'},organization:{}},...over})
const patRepos=(names=['Users','Submissions','Database'])=>names.map(name=>({name,full_name:'Orbit-Oj/'+name,private:true}))
const now=Date.parse('2026-12-19T01:00:00Z')
test('PAT allowlist rejects write, admin, all-repo, unlimited, unknown scopes and unauthorized Mail',async()=>{
  const {allowedPat,allowedPatRepos}=await import('../tools/registration.mjs')
  assert(allowedPat(patReq(),{now}))
  for(const req of [patReq({repository_selection:'all'}),patReq({owner:{type:'User',id:Number(OWNER),login:'mazijun123'}}),patReq({token_name:'Other'}),patReq({token_expires_at:null}),patReq({token_expires_at:'2028-01-01T00:00:00Z'}),patReq({permissions:{repository:{contents:'write',issues:'write',metadata:'read'}}}),patReq({permissions:{repository:{contents:'read',issues:'write',metadata:'read',actions:'read'}}}),patReq({permissions:{repository:{contents:'read',issues:'write',metadata:'read'},organization:{members:'read'}}})])assert(!allowedPat(req,{now}))
  assert(allowedPatRepos(patRepos()));assert(!allowedPatRepos(patRepos(['Users','Submissions','Database','Mail'])));assert(allowedPatRepos(patRepos(['Users','Submissions','Database','Mail']),{mail:true}));assert(!allowedPatRepos(patRepos(['Users','Submissions','Database','Website']),{mail:true}));assert(!allowedPatRepos(patRepos(['Users','Submissions'])));assert(!allowedPatRepos([...patRepos(),patRepos()[0]]))
})
test('PAT queue never approves unchecked or non-member requests; check-only cannot approve',async()=>{
  const {reviewPats}=await import('../tools/registration.mjs'),f=fake(),approved=[]
  f.memberships.user42={state:'active',role:'member'}
  await handleRequest(f.api,issue())
  let requests=[patReq(),patReq({id:10,owner:{type:'User',id:43,login:'user43'}}),patReq({id:11,repository_selection:'all'})]
  const api=async(path,opt)=>{
    if(path.includes('/personal-access-token-requests?'))return requests
    if(path.includes('/personal-access-token-requests/9/repositories'))return patRepos()
    if(path.endsWith('/personal-access-token-requests/9')&&opt?.method==='POST'){approved.push(opt.body.action);return null}
    return f.api(path,opt)
  }
  assert.deepEqual(await reviewPats(api,{checkOnly:true,now}),{seen:3,approved:0});assert.deepEqual(approved,[])
  assert.deepEqual(await reviewPats(api,{now}),{seen:3,approved:1});assert.deepEqual(approved,['approve'])
  f.teams.user42={state:'pending',role:'member'};assert.equal((await reviewPats(api,{now})).approved,0)
})
