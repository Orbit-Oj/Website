import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,writeFileSync,mkdirSync,readFileSync,rmSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {transact} from '../lib/worker.mjs'
import {request,empty} from '../lib/core.mjs'
import {stableUpdate,normalizeProblem} from '../lib/github.mjs'
test('private worker makes an atomic git push and rejects an edit from the author',async()=>{
  const base=mkdtempSync(join(tmpdir(),'orbit-worker-')),old=process.cwd()
  const run=(...a)=>execFileSync('git',a,{stdio:'pipe',encoding:'utf8'}).trim()
  try{
    process.chdir(base);run('init','--bare','-b','main','remote');run('clone','remote','work')
    process.chdir('work')
    mkdirSync('data')
    writeFileSync('members.json',JSON.stringify({members:[{login:'alice',id:'1',role:'owner'},{login:'bob',id:'2',role:'member'}]}))
    writeFileSync('data/state.json',JSON.stringify(empty('Submissions')))
    run('add','.');run('-c','user.name=test','-c','user.email=test@example.com','commit','-m','test');run('push','origin','HEAD:main')
    const req=request('record',{task:'CF4A',language:'C++17',code:'// user-supplied text\nint main(){}'})
    const input={scope:'Submissions',actor:'2',req}
    await transact(input);const commit=run('rev-parse','HEAD')
    await transact(input);assert.equal(run('rev-parse','HEAD'),commit)
    const update={...input,req:request('edit',{key:'orbit-'+req.id,rev:1,note:'checked',result:'WA'})}
    await assert.rejects(transact(update))
    await transact({...update,actor:'1'})
    const data=JSON.parse(run('--git-dir=../remote','show','main:data/state.json'))
    assert.equal(data.records['orbit-'+req.id].result,'WA')
    assert.equal(run('--git-dir=../remote','show','main:code/'+req.id+'.txt'),req.p.code)
    assert.equal(JSON.parse(readFileSync('audit/'+update.req.id+'.json')).actor,'1')
  }finally{process.chdir(old);rmSync(base,{recursive:true,force:true})}
})
test('installer checks accept stable owned releases only, compare numerically',()=>{
  const file={name:'Orbit-OJ.apk',sha256:'a'.repeat(64),size:30,url:'https://github.com/Orbit-Oj/Releases/releases/download/v1.10.0/Orbit-OJ.apk'}
  const catalog={schema:1,versions:[{version:'1.10.0',files:[file]}]}
  assert.equal(stableUpdate(catalog,'1.9.9').version,'1.10.0')
  assert.equal(stableUpdate(catalog,'1.11.0'),null)
  file.url='https://example.com/Orbit-OJ.apk';assert.throws(()=>stableUpdate(catalog,'0.1.0'))
})
test('untrusted packs cannot create javascript links or paths outside problems/',()=>{
  const x={oj:'cf',id:'CF4A',title:'demo',level:'800',tags:[]}
  assert.throws(()=>normalizeProblem({...x,url:'javascript:alert(1)'}))
  assert.throws(()=>normalizeProblem({...x,detailFile:'problems/../members.json'}))
})
