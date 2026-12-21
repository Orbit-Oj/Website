import vm from 'node:vm'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {join} from 'node:path'
const html=fs.readFileSync(join(process.argv[2]||'checked-dist','preview.html'),'utf8')
function part(a,b){const i=html.indexOf(a),j=html.indexOf(b,i);assert.ok(i>=0&&j>i);return html.slice(i,j)}
const source=part('const atResultKey=', 'function atResultButton(')+part('function matchingCfRecords(', 'function localYbtRows(')
const init=({missing=false,blocked=false}={})=>{
 let now=600000,nextId=0
 const log=[],timers=new Map(),storage={}
 const me={id:'42',links:{at:'abc',cf:'abc'}}
 const document={visibilityState:'visible',addEventListener(){}}
 const context={
   me,session:1,records:{},document,window:{addEventListener(){}},Date:{now:()=>now,parse:Date.parse},
   local:k=>storage[k],save:(k,v)=>{storage[k]=v;return true},orbitV2CanSubmit:()=>true,
   orbitActiveCaps:{cfPracticeImport:true,atResults:true},request:()=>({}),uuid:()=>crypto.randomUUID(),
   toast(){},render(){},setTimeout:(fn,delay)=>{timers.set(++nextId,{fn,due:now+delay});return nextId},
   clearTimeout:id=>timers.delete(id),
   orbitV2Reader:{
     async submit(){log.push(['cf',now])},
     async records(){return {records:missing?{}:{x:{oj:'cf',origin:'query',task:'CF100A',handle:'ABC',time:new Date(605000).toISOString(),result:'AC'}}}},
     async atcoderResult(){log.push(['at',now]);if(blocked)throw Object.assign(Error(),{status:429,waitSeconds:90})
       return {count:1,pending:missing||log.length<2}}
   }
 }
 const schedule=vm.runInNewContext(source+';maybeSyncReturnedAtCoder',context)
 const tick=async()=>{if(!timers.size)return false;const [k,v]=timers.entries().next().value
   timers.delete(k);now=v.due;v.fn();await new Promise(r=>setImmediate(r));return true}
 const at='pending-atcoder-result',cf='pending-codeforces-result'
 storage[at]={since:600,contest:'abc123',task:'abc123_a',handle:'abc',auto:false}
 storage[cf]={since:600,task:'CF100A',handle:'abc',auto:false}
 return {schedule,tick,log,storage,document,at,cf,me}
}
for(const flags of [{},{missing:true},{blocked:true}]){
 const {schedule,tick,log,storage,at,cf,document}=init(flags)
 document.visibilityState='hidden';schedule();assert.equal(await tick(),false)
 document.visibilityState='visible';schedule();schedule()
 for(let n=0;n<12&&await tick();n++){}
 assert.equal(await tick(),false)
 for(let i=1;i<log.length;i++)assert.ok(log[i][1]-log[i-1][1]>=(flags.blocked&&log[i-1][0]==='at'?90000:22000))
 if(flags.missing)assert.equal(log.length,6)
 else if(flags.blocked)assert.equal(log.length,4)
 else {assert.deepEqual(log,[['at',608000],['cf',630000],['at',652000]]);assert.equal(storage[cf],null);assert.equal(storage[at],null)}
}
const {schedule,me,tick,log}=init()
schedule();me.links.at=me.links.cf='different';await tick();assert.equal(log.length,0)
const candidates=vm.runInNewContext(part('function ybtCloudCandidates','async function ybtUploadGrades')+';ybtCloudCandidates',{
 normalize:(oj,h,x)=>x, records:{records:{'ybt-42-10':{result:'WAIT',score:null},'ybt-42-11':{result:'AC',score:100},'ybt-42-12':{correctedBy:'admin'}}}
})
const selected=candidates('Uid12','42',['10','11','12','13'].map(rid=>({rid,result:'AC',score:100,points:[1]})))
assert.equal(selected.map(x=>x.rid).join(','),'10,13');assert.ok(selected.every(x=>!('points'in x)))
console.log('PASS site scheduler: early return, independent pending targets, no overlap, max retries, hidden tabs, rate limits, binding changes and YBT corrections')
