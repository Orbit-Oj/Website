import test from 'node:test'
import assert from 'node:assert/strict'
import {taskJob,fromOrbit,allowedPage} from '../extension/protocol.mjs'
import {normalizeProblem} from '../lib/github.mjs'
import {makeSearch} from '../lib/catalog.mjs'
test('remote jobs canonicalize native problem identities and refuse alternate host',()=>{
 const cf=taskJob({oj:'cf',id:'CF4A',handle:'alice',code:'int main(){}'})
 assert.equal(cf.destination,'https://codeforces.com/contest/4/submit?submittedProblemIndex=A')
 assert.ok(allowedPage(cf,cf.destination))
 assert.ok(!allowedPage(cf,'https://codeforces.com/contest/5/submit'))
 const at=taskJob({oj:'at',id:'abc350_f',url:'https://atcoder.jp/contests/abc350/tasks/abc350_f',handle:'alice',code:'int main(){}'})
 assert.ok(allowedPage(at,at.destination))
 assert.throws(()=>taskJob({...at,url:'https://evil.example/contests/abc350/tasks/abc350_f'}))
 assert.throws(()=>taskJob({...cf,oj:'lg'}))
 assert.throws(()=>taskJob({...cf,code:'github_pat_secret'}))
 assert.ok(!fromOrbit('https://orbit-oj.github.io.evil.example/Website/'))
 assert.ok(fromOrbit('https://orbit-oj.github.io/Website/'))
})
test('YBT native ID, bare number and official link search',()=>{
 const x=normalizeProblem({id:'YBT1001',oj:'ybt',title:'练习',level:'暂无评定',tags:[],url:'https://ybt.ssoier.cn/problem_show.php?pid=1001'})
 const s=makeSearch([x])
 for(const q of ['YBT1001','1001','一本通 1001',x.url])assert.equal(s.get(q)?.id,x.id)
})
