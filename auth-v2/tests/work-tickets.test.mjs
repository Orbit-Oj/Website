import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {serveWorkTickets,servePublicWorkTickets,workTicketsEnabled,WORK_TICKETS_ROUTE,PUBLIC_WORK_TICKETS_ROUTE,TICKET_PUBLICATION_ROUTE} from '../staging/work-tickets.mjs';
import {readFreshSiteRoster} from '../staging/enrollment.mjs';
import {overlayMemberRoster,readPolicyMap} from '../staging/member-permissions.mjs';

const origin='https://orbit.example',now=()=>Math.floor(Date.now()/1000),hash=id=>String(id).repeat(43);
const uid=()=>crypto.randomUUID();
function fixture(){
  const raw=new DatabaseSync(':memory:');
  const migrations=new URL('../migrations/',import.meta.url);
  for(const name of readdirSync(migrations).filter(n=>n.endsWith('.sql')).sort())raw.exec(readFileSync(new URL(name,migrations),'utf8'));
  const run=(sql,...args)=>raw.prepare(sql).run(...args);
  for(const id of [1,2,3,4,5]){
    run('INSERT INTO orbit_v2_members VALUES (?,?,1)',id,id===1?'owner':id===5?'admin':'member');
    if(id!==1&&id!==5)run("INSERT INTO orbit_v2_enrollment VALUES (?,?,'approved',?,?,1)",id,'user'+id,now(),now());
    run('INSERT INTO orbit_v2_sessions VALUES (?,?,?,?)',hash(id),id,'user'+id,now()+300);
  }
  const db={
    prepare(sql){const bound=(...args)=>({
      async first(){return raw.prepare(sql).get(...args)??null},
      async all(){return {results:raw.prepare(sql).all(...args)}}
    });return {...bound(),bind:bound}},
    async batch(stmts){raw.exec('BEGIN');try{const r=[];for(const q of stmts)r.push(await q.all());raw.exec('COMMIT');return r}catch(e){raw.exec('ROLLBACK');throw e}}
  };
  let canonical=[{id:'1',login:'user1',role:'owner'},{id:'5',login:'user5',role:'admin'}];
  const readRoster=async()=>overlayMemberRoster(await readFreshSiteRoster(db,canonical),await readPolicyMap(db));
  const policy=(id,{admin=0,post=1,basic=1}={})=>run(`INSERT INTO orbit_v2_member_permissions VALUES (?,1,?,?,1,1,1,?,1,?)
    ON CONFLICT(github_id) DO UPDATE SET revision=revision+1,special_admin=excluded.special_admin,basic_access=excluded.basic_access,post_tickets=excluded.post_tickets`,id,admin,basic,post,now());
  async function call(id,payload=null,query='',opts={}){
    const req=new Request(origin+(opts.route??WORK_TICKETS_ROUTE)+query,{method:payload?'POST':'GET',
      headers:{...(payload?{'Content-Type':'application/json',Origin:origin}:{}),...opts.headers},...(payload?{body:JSON.stringify(payload)}:{})});
    const r=await (opts.route===PUBLIC_WORK_TICKETS_ROUTE?servePublicWorkTickets:serveWorkTickets)(req,{enabled:true,db,origin,session:id?{github_id:id,session_hash:hash(id)}:null,readRoster,...opts.options});
    return {status:r.status,body:await r.json(),cache:r.headers.get('Cache-Control')};
  }
  return {raw,run,db,call,policy,readRoster,removeCanonical:()=>canonical=[]};
}
const create=(id=uid())=>({id,op:'create',title:'网页加载失败',category:'bug',text:'这里有一个问题 <script>alert(1)</script>'});
const reply=(ticket,revision,text='已复现')=>({id:uid(),op:'reply',ticket,revision,text});
const status=(ticket,revision,status='resolved')=>({id:uid(),op:'status',ticket,revision,status});
test('feature is opt-in and only available with OAuth D1 and member policies',()=>{
  const env={ORBIT_WORK_TICKETS:'enabled',ORBIT_MEMBER_PERMISSIONS:'enabled',ORBIT_OAUTH_ENROLLMENT:'owner-review-v1',ORBIT_PREVIEW_STORAGE:'d1-durable',ORBIT_GATEWAY:'read-only-v1',ORBIT_PREVIEW_ASSET:'enabled',DB:{}};
  assert.equal(workTicketsEnabled(env),true);
  for(const k of Object.keys(env))assert.equal(workTicketsEnabled({...env,[k]:undefined}),false,k);
});
test('private ticket lifecycle, role separation, optimistic revision, idempotency',async()=>{
  const {call,raw}=fixture(),v=create(),q='?ticket='+v.id;
  assert.equal((await call(null)).status,401);
  assert.equal((await call(2,v)).status,200);
  assert.equal((await call(2,v)).status,200);
  assert.equal((await call(2,{...v,text:'changed'})).status,409);
  let r=await call(2,null,q);
  assert.equal(r.status,200);assert.equal(r.cache,'private, no-store');assert.equal(r.body.ticket.revision,1);
  assert.equal(r.body.events[0].text,v.text);
  assert.equal((await call(3)).body.items.length,0);
  assert.equal((await call(3,null,q)).status,404);
  assert.equal((await call(3,reply(v.id,1))).status,404);
  assert.equal((await call(2,status(v.id,1))).status,403);
  assert.equal((await call(1)).body.canManage,true);
  const msg=reply(v.id,1);
  assert.equal((await call(1,msg)).status,200);
  assert.equal((await call(1,msg)).status,200);
  assert.equal((await call(2,reply(v.id,1))).status,409);
  assert.equal((await call(2,reply(v.id,2))).status,200);
  assert.equal((await call(5,status(v.id,3,'processing'))).status,200);
  assert.equal((await call(1,status(v.id,4))).status,200);
  assert.equal((await call(2,reply(v.id,5))).status,409);
  assert.equal((await call(1,status(v.id,5,'open'))).status,200);
  r=await call(2,null,q);
  assert.equal(r.body.ticket.status,'open');assert.equal(r.body.ticket.revision,6);
  assert.equal(r.body.events.length,6);
  assert.equal(raw.prepare('SELECT count(*) n FROM orbit_v2_ticket_events').get().n,6);
});
test('post permission and special admin policy enforced in D1; no elevated access after revocation',async()=>{
  const {call,policy,run,removeCanonical}=fixture(),v=create(),q='?ticket='+v.id;
  assert.equal((await call(2,v)).status,200);
  policy(2,{post:0});
  assert.equal((await call(2,null,q)).status,200);
  assert.equal((await call(2,create())).status,403);
  assert.equal((await call(2,reply(v.id,1))).status,403);
  policy(3,{admin:1,post:0});
  assert.equal((await call(3,null,q)).body.canManage,true);
  assert.equal((await call(3,create())).status,403);
  assert.equal((await call(3,reply(v.id,1))).status,200);
  policy(3,{admin:0});
  assert.equal((await call(3,null,q)).status,404);
  assert.equal((await call(3,status(v.id,2))).status,403);
  policy(2,{basic:0});assert.equal((await call(2,null,q)).status,403);
  removeCanonical();assert.equal((await call(1,null,q)).status,403);
  run('UPDATE orbit_v2_members SET active=0 WHERE github_id=4');
  assert.equal((await call(4,create())).status,403);
});
test('session/policy changes between roster and mutation cannot authorize writes',async()=>{
  const {call,policy,readRoster,run}=fixture(),v=create();
  assert.equal((await call(2,v)).status,200);
  policy(3,{admin:1});
  const options={readRoster:async()=>{const roster=await readRoster();policy(3);return roster}};
  assert.equal((await call(3,reply(v.id,1),'',{options})).status,404);
  const expired={readRoster:async()=>{const roster=await readRoster();run('DELETE FROM orbit_v2_sessions WHERE github_id=2');return roster}};
  assert.equal((await call(2,reply(v.id,1),'',{options:expired})).status,401);
});
test('origin, payload validation, pagination and rate limiting',async()=>{
  const {call}=fixture();
  assert.equal((await call(2,create(),'',{headers:{Origin:'https://evil.example'}})).status,403);
  assert.equal((await call(2,null,'',{headers:{'Sec-Fetch-Site':'cross-site'}})).status,403);
  assert.equal((await call(2,create(),'',{options:{enabled:false}})).status,404);
  for(const bad of [{...create(),actor:1},{...create(),text:'a'.repeat(4097)},{...create(),category:'fake'},{...create(),title:' '}])assert.equal((await call(2,bad)).status,400);
  assert.equal((await call(2,null,'?offset=1&offset=2')).status,400);
  for(let i=0;i<10;i++)assert.equal((await call(2,create())).status,200);
  assert.equal((await call(2,create())).status,429);
  assert.equal((await call(2)).body.items.length,10);
  assert.equal((await call(2,null,'?offset=50')).body.items.length,0);
});

test('public board is opt-in, isolated from private IDs and timeline, and revocable',async()=>{
  const {call,raw}=fixture(),ticket=create(),another=create(),privateQuery='?ticket='+ticket.id;
  const board={route:PUBLIC_WORK_TICKETS_ROUTE},staff={route:TICKET_PUBLICATION_ROUTE};
  await call(2,ticket);await call(4,another);await call(1,reply(ticket.id,1,'PRIVATE_NOTE'));
  assert.deepEqual((await call(null,null,'',board)).body,{items:[],nextOffset:null});
  assert.equal((await call(null,null,privateQuery,staff)).status,401);
  assert.equal((await call(2,null,privateQuery,staff)).status,403);
  const publish={ticket:ticket.id,op:'publish',revision:0,title:'部分页面加载异常',summary:'站务正在排查加载异常。',status:'processing'};
  assert.equal((await call(2,publish,'',staff)).status,403);
  assert.equal((await call(1,{...publish,author:'member'},'',staff)).status,400);
  assert.equal((await call(1,publish,'',staff)).status,200);
  assert.equal((await call(1,publish,'',staff)).status,409);
  const r=await call(null,null,'',board);
  assert.equal(r.status,200);assert.equal(r.cache,'private, no-store');
  assert.equal(r.body.items.length,1);
  const [publicRow]=r.body.items;
  assert.deepEqual(Object.keys(publicRow).sort(),['id','status','summary','title']);
  assert.notEqual(publicRow.id,ticket.id);
  assert.equal(publicRow.title,publish.title);
  assert.ok(!JSON.stringify(r.body).includes(ticket.id)&&!JSON.stringify(r.body).includes('PRIVATE_NOTE')&&!JSON.stringify(r.body).includes('user2'));
  assert.equal((await call(null,publish,'',board)).status,405);
  assert.equal((await call(null,null,privateQuery,board)).status,400);
  assert.equal((await call(3,null,privateQuery)).status,404);
  assert.equal((await call(2,null,privateQuery)).body.events[1].text,'PRIVATE_NOTE');
  assert.equal((await call(1,{ticket:ticket.id,op:'withdraw',revision:1},'',staff)).status,200);
  assert.deepEqual((await call(null,null,'',board)).body.items,[]);
  const tombstone=raw.prepare('SELECT public_id,title,summary,status FROM orbit_v2_ticket_publications WHERE private_id=?').get(ticket.id);
  assert.ok(Object.values(tombstone).every(x=>x===null));
  assert.equal((await call(1,{...publish,revision:2},'',staff)).status,200);
  assert.notEqual((await call(null,null,'',board)).body.items[0].id,publicRow.id);
  assert.equal(raw.prepare('SELECT count(*) n FROM orbit_v2_ticket_events').get().n,3);
});

test('publication writes obey current live permissions and a stale revision cannot restore withdrawn text',async()=>{
  const {call,policy,readRoster}=fixture(),ticket=create(),staff={route:TICKET_PUBLICATION_ROUTE};
  await call(2,ticket);policy(3,{admin:1});
  const v={ticket:ticket.id,op:'publish',revision:0,title:'Title',summary:'Summary',status:'open'};
  const expired={...staff,options:{readRoster:async()=>{const r=await readRoster();policy(3);return r}}};
  assert.equal((await call(3,v,'',expired)).status,403);
  assert.equal((await call(1,v,'',staff)).status,200);
  assert.equal((await call(1,{...v,revision:1,summary:'Updated'},'',staff)).status,200);
  assert.equal((await call(1,{ticket:ticket.id,op:'withdraw',revision:2},'',staff)).status,200);
  assert.equal((await call(1,{...v,revision:2,summary:'Must not return'},'',staff)).status,409);
  assert.equal((await call(null,null,'',{route:PUBLIC_WORK_TICKETS_ROUTE})).body.items.length,0);
});
