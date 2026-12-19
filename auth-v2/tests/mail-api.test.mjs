import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mailAvailable,mailRoute,serveMail} from '../staging/mail-api.mjs';
import {b64,request,rsa} from '../../lib/core.mjs';
import {openLetter,seal} from '../../lib/mail.mjs';

const origin='https://orbit-auth.test';
const base='/api/oj/mail';
const a='1367e387-c7c4-4464-83d9-4addc741c2f3';
const b='1457e387-c7c4-4464-83d9-4addc741c2f3';
const c='1467e387-c7c4-4464-83d9-4addc741c2f3';
const version=i=>i.toString(16).padStart(40,'0');
const mk=(id,by)=>({id,by,at:'2026-12-19T10:00:00Z',seq:1});
const pair=async()=>{
  const keys=await crypto.subtle.generateKey({...rsa,modulusLength:2048,publicExponent:new Uint8Array([1,0,1])},true,['encrypt','decrypt']);
  return {pub:b64(await crypto.subtle.exportKey('spki',keys.publicKey)),private:keys.privateKey};
};

function fixture(){
  const data={
    version:1,
    state:{keys:{42:'demo42',77:'demo77',99:'demo99',11:'demo11'},threads:{
      'd-42-77':{ids:['42','77'],read:{42:1},messages:[mk(a,'77')]},
      'd-77-99':{ids:['77','99'],read:{77:1},messages:[mk(b,'99')]}
    },done:{[a]:{actor:'77',summary:'other receipt'},[b]:{actor:'42',summary:'own receipt'}}},
    roster:{members:['42','77','99','11'].map(id=>({id,role:id==='11'?'owner':'member',login:'m'+id}))},
    grants:['42','77','99'], letters:new Map([[a,{body:'cipher',iv:'iv',wrapped:{42:'own',77:'other'}}]]),
  };
  const events=[];
  const storage={
    snapshot:async repo=>{
      assert.equal(repo,'Mail');events.push('snapshot');
      return {head:version(data.version),state:structuredClone(data.state),roster:structuredClone(data.roster),mailAllowedIds:[...data.grants]};
    },
    readMailLetter:async (head,id)=>{
      assert.equal(head,version(data.version));events.push('letter:'+id);
      return data.letters.get(id);
    },
    compareAndWrite:async (repo,head,files)=>{
      assert.equal(repo,'Mail');assert.equal(head,version(data.version));events.push('commit');
      data.state=JSON.parse(files['data/state.json']);data.version++;
      for(const [path,value] of Object.entries(files)) {
        const match=/^mail\/letters\/(.+)\.json$/.exec(path);
        if(match) data.letters.set(match[1],JSON.parse(value));
      }
      return true;
    }
  };
  const options={enabled:true,origin,session:{id:'42'},storage,consumeQuota:async v=>{events.push(v);return true;}};
  const get=(path=base,headers={},overrides={})=>serveMail(new Request(origin+path,{headers}),{...options,...overrides});
  const post=(body,headers={},overrides={})=>serveMail(new Request(origin+base,{method:'POST',
    headers:{Origin:origin,'Content-Type':'application/json',...headers},body:typeof body==='string'?body:JSON.stringify(body)}),{...options,...overrides});
  return {options,storage,data,events,get,post};
}

test('disabled, guest, wrong origin, unrecognized path or method never reaches storage',async()=>{
  const f=fixture();
  const valid=base+'/letters/d-42-77/'+a;
  assert.equal(mailRoute(base),true);
  assert.equal(mailRoute(valid),true);
  for(const path of [base+'/',base+'/x',base+'/letters/d-42-77/123',valid+'/extra',base+'/letters/%64-42-77/'+a]){
    assert.equal(mailRoute(path),false);
    assert.equal((await f.get(path)).status,404);
  }
  assert.equal((await f.get(base,{}, {enabled:false})).status,404);
  assert.equal((await f.get(base,{}, {consumeQuota:undefined})).status,404);
  assert.equal((await f.get(base,{}, {session:null})).status,401);
  assert.equal((await f.get(base,{'Sec-Fetch-Site':'same-site'})).status,403);
  assert.equal((await f.get(base,{'Origin':'https://else.test'})).status,403);
  assert.equal((await f.get(base+'?latest=yes')).status,404);
  assert.equal((await f.post({}, {Origin:'null'})).status,403);
  assert.equal((await f.post({}, {'Content-Type':'text/plain'})).status,415);
  assert.equal((await f.post('{}',{ 'Content-Length':'44991'})).status,413);
  assert.equal((await f.post('a'.repeat(44991))).status,413);
  assert.equal((await serveMail(new Request(origin+valid,{method:'POST'}),f.options)).status,405);
  assert.equal(f.events.length,0);
});

test('explicit grant and active canonical membership are both required',async()=>{
  const f=fixture();
  assert.equal(await mailAvailable(f.options),true);
  const owner={...f.options,session:{id:'11',role:'owner'}};
  assert.equal(await mailAvailable(owner),false);
  assert.equal((await f.get(base,{},owner)).status,403);
  f.data.roster.members[0].active=0;
  assert.equal(await mailAvailable(f.options),false);
  assert.equal((await f.get()).status,403);
  assert.equal((await f.post(request('key',{pub:'unused'},c))).status,403);
  assert.ok(f.events.every(x=>x==='snapshot'));
});

test('index excludes other participants’ conversations and private ciphertext is pinned/filtered',async()=>{
  const f=fixture();
  const index=await f.get();
  assert.equal(index.status,200);
  assert.equal(index.headers.get('Cache-Control'),'private, no-store');
  assert.equal(index.headers.get('Access-Control-Allow-Origin'),null);
  const value=await index.json();
  assert.deepEqual(Object.keys(value.threads),['d-42-77']);
  assert.deepEqual(value.done,{[b]:{summary:'own receipt'}});
  assert.equal(value.keys[11],undefined);
  const inaccessible=await f.get(base+'/letters/d-77-99/'+b);
  assert.deepEqual([inaccessible.status,await inaccessible.json()],[404,{error:'not_found'}]);
  assert.ok(!f.events.includes('letter:'+b));
  const ok=await f.get(base+'/letters/d-42-77/'+a);
  assert.deepEqual([ok.status,await ok.json()],[200,{body:'cipher',iv:'iv',wrapped:{42:'own'}}]);
});

test('rejects impersonated/unknown/ungranted recipients and invalid write operations',async()=>{
  const f=fixture();
  const attempts=[
    [{...request('key',{pub:'invalid'},c),actor:'11'},400],
    [request('probe',{},c),400],
    [request('read',{thread:'d-77-99',seq:1},c),403],
    [request('send',{thread:'d-11-42',ids:['11','42'],box:{}},c),403],
    [request('send',{thread:'d-77-99',ids:['77','99'],box:{}},c),403],
    [request('send',{thread:'d-42-77',ids:['42','77'],box:{},sender:'77'},c),403]
  ];
  for(const [input,status] of attempts) assert.equal((await f.post(input)).status,status);
  assert.ok(f.events.every(x=>x==='snapshot'));
});

test('public key enrollment, encrypted send and recipient-side decryption work, with idempotent write and read receipts',async()=>{
  const f=fixture();
  const [alice,bob]=await Promise.all([pair(),pair()]);
  delete f.data.state.keys[42];
  f.data.state.keys[77]=bob.pub;
  const newKey=request('key',{pub:alice.pub},crypto.randomUUID());
  assert.equal((await f.post(newKey)).status,200);
  assert.equal(f.data.state.keys[42],alice.pub);
  const sent=await seal(f.data.state.keys,'42',['77'],'Mail API support test','d-42-77');
  assert.equal((await f.post(sent)).status,200);
  assert.equal((await f.post(sent)).status,200); // same UUID and content, never append twice
  assert.equal(f.events.filter(x=>x==='commit').length,2);
  assert.equal(f.data.state.threads['d-42-77'].messages.length,2);
  const response=await f.get(base+'/letters/d-42-77/'+sent.id,{}, {session:{id:'77'}});
  const box=await response.json();
  assert.equal(response.status,200);
  assert.deepEqual(Object.keys(box.wrapped),['77']);
  const t=f.data.state.threads['d-42-77'];
  const letter=await openLetter(bob.private,'77','d-42-77',t.ids,t.messages.at(-1),box);
  assert.equal(letter.text,'Mail API support test');
  assert.equal((await f.post(request('read',{thread:'d-42-77',seq:2}),{}, {session:{id:'77'}})).status,200);
  assert.equal(f.data.state.threads['d-42-77'].read[77],2);
  assert.ok(f.events.some(x=>x?.actor==='42'&&x.operation==='send'));
});

test('quota blocks writes and a grant revoked during a head conflict prevents retry',async()=>{
  const f=fixture();
  const valid=request('read',{thread:'d-42-77',seq:1},c);
  assert.equal((await f.post(valid,{}, {consumeQuota:async()=>false})).status,429);
  assert.ok(!f.events.includes('commit'));
  let attempts=0;
  const storage={...f.storage,compareAndWrite:async()=>{attempts++;f.data.grants=['77','99'];return false;}};
  assert.equal((await f.post(valid,{}, {storage})).status,403);
  assert.equal(attempts,1);
});

test('Worker runtime serves a fixture Mail read and write through fetch',async t=>{
  const {Miniflare}=await import('miniflare');
  const {fileURLToPath}=await import('node:url');
  const root=fileURLToPath(new URL('../../',import.meta.url));
  const moduleFiles=['auth-v2/staging/mail-api.mjs','auth-v2/staging/mail-read-service.mjs','auth-v2/staging/write-service.mjs','lib/core.mjs'];
  const mf=new Miniflare({modulesRoot:root,compatibilityDate:'2025-11-01',modules:[
    {type:'ESModule',path:root+'mail-router-fixture.mjs',contents:`
      import {serveMail} from './auth-v2/staging/mail-api.mjs';
      export default {fetch(req) {
        const session={id:'42'};
        const roster={members:[{id:'42',role:'owner'}]};
        const storage={
          snapshot:async()=>({head:'a'.repeat(40),state:{done:{},keys:{},threads:{}},roster,mailAllowedIds:['42']}),
          readMailLetter:async()=>null,
          compareAndWrite:async(repo,head,files)=>repo==='Mail' && head==='a'.repeat(40) && Object.hasOwn(files,'data/state.json')
        };
        return serveMail(req,{origin:${JSON.stringify(origin)},enabled:true,session,storage,consumeQuota:async()=>true});
      }};
    `},...moduleFiles.map(path=>({type:'ESModule',path:root+path}))
  ]});
  t.after(()=>mf.dispose());
  const get=await mf.dispatchFetch(origin+base);
  assert.equal(get.status,200);
  assert.deepEqual(await get.json(),{keys:{},threads:{},done:{}});
  const k=await pair();
  const post=await mf.dispatchFetch(origin+base,{method:'POST',
    headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(request('key',{pub:k.pub},c))});
  assert.equal(post.status,200);
  assert.deepEqual(await post.json(),{summary:'公钥已登记'});
});
