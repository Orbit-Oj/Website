import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readMyMailIndex,readMyMailLetter} from '../staging/mail-read-service.mjs';
const a='1367e387-c7c4-4464-83d9-4addc741c2f3',b='1457e387-c7c4-4464-83d9-4addc741c2f3';
const make=()=>{
  const roster={members:['42','77','99','11'].map(id=>({id,role:'member',login:'m'+id}))};
  const item=(id,by)=>({id,by,at:'2026-12-19T10:00:00Z',seq:1});
  const state={keys:{42:'test1',77:'test2',99:'test3',11:'notGranted'},threads:{
    'd-42-77':{ids:['42','77'],read:{42:1,77:0},messages:[item(a,'77')]},
    'd-77-99':{ids:['77','99'],read:{77:1},messages:[item(b,'99')]},
  },done:{[a]:{actor:'77',summary:'other receipt'},[b]:{actor:'42',summary:'own receipt'}}};
  return {session:{id:'42'},state,roster,mailGrants:['42','77','99']};
};
test('inbox returns only the account participant metadata and own receipts',()=>{
  const opts=make();
  const r=readMyMailIndex(opts);
  assert.equal(r.status,200);
  assert.deepEqual(Object.keys(r.body.threads),['d-42-77']);
  assert.deepEqual(r.body.done,{[b]:{summary:'own receipt'}});
  assert.equal(r.body.keys[11],undefined);
  assert.equal(readMyMailIndex({...opts,session:{id:'11',role:'owner'}}).status,403);
});
test('letter reads are authorized before private fetch and return only the requester key envelope',async()=>{
  const opts=make(), calls=[];
  const readPrivateLetter=async p=>{calls.push(p);return {wrapped:{42:'mine',77:'theirs'},body:'cipher',iv:'testIv'}};
  assert.equal((await readMyMailLetter({...opts,thread:'d-77-99',id:b,readPrivateLetter})).status,404);
  assert.equal((await readMyMailLetter({...opts,thread:'d-42-77',id:b,readPrivateLetter})).status,404);
  assert.equal((await readMyMailLetter({...opts,session:{id:'11',role:'owner'},thread:'d-42-77',id:a,readPrivateLetter})).status,403);
  assert.equal(calls.length,0);
  assert.deepEqual(await readMyMailLetter({...opts,thread:'d-42-77',id:a,readPrivateLetter}),{status:200,body:{wrapped:{42:'mine'},body:'cipher',iv:'testIv'}});
  assert.deepEqual(calls,['mail/letters/'+a+'.json']);
});
