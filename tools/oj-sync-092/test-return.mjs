import vm from 'node:vm'
import fs from 'node:fs'
import assert from 'node:assert/strict'
let t=100000,id=0,events={},timers=new Map(),clicked=[]
const on=(key,fn)=>events[key]=fn
const window={addEventListener:on}
let found=true
const document={visibilityState:'visible',hasFocus:()=>true,addEventListener:on,querySelector:s=>s.startsWith('button[')&&found?{getClientRects:()=>[1],textContent:'同步刚才的 '+(s.includes('cfResultSync')?'Codeforces':'AtCoder')+' 提交',click:()=>clicked.push(t)}:null}
vm.runInNewContext(fs.readFileSync('helper-092/return.js','utf8'),{document,window,top:window,location:new URL('https://orbit-oj-auth-lab.pages.dev/app'),Date:{now:()=>t},clearTimeout:id=>timers.delete(id),setTimeout:(fn,ms)=>{timers.set(++id,{fn,at:t+ms});return id}})
function go(at=false,isTrusted=true){
 events.click({isTrusted,target:{closest:s=>s.startsWith('a[')?{target:'_blank',href:at?'https://atcoder.jp/contests/abc123/submit?taskScreenName=abc123_a':'https://codeforces.com/problemset/problem/123/A'}:null}})
 events.blur();events.focus()
}
function run(){for(const [id,x] of timers){timers.delete(id);t=x.at;x.fn();return true}}
go(false,false);assert.equal(timers.size,0)
go();go(true);while(run()){}
assert.deepEqual(clicked,[132000,164000,196000,228000])
go();found=false;run();assert.equal(clicked.length,4)
go();events.pagehide();assert.equal(timers.size,0)
console.log('PASS return sync, two platforms staggered, bounded retries, no synthetic launches, stop on result/page exit')
