import test from 'node:test'
import assert from 'node:assert/strict'
import {applyRequest,request,empty,linksFor} from '../lib/core.mjs'
const roster={members:['owner','admin','member','member'].map((role,i)=>({id:String(i+1),login:'t'+(i+1),role,links:{}}))}
function box(){
 let state=empty('Submissions')
 return async (actor,req,fetchRows)=>{
   const next=await applyRequest({scope:'Submissions',actor,req,state,roster,now:'2026-12-18T12:00:00Z',fetchRows})
   state=next.state
   return state
 }
}
test('OJ ownership needs a separate review, duplicate claims and replay rejected',async()=>{
 const run=box(),claim=request('bind',{oj:'cf',handle:'sample_42'})
 const s=await run('3',claim)
 assert.equal(linksFor(roster.members[2],s).cf,null)
 await assert.rejects(run('3',request('sync',{oj:'cf'})))
 const approve=request('review',{ticket:claim.id,accept:true})
 await assert.rejects(run('3',approve))
 const good=await run('2',approve)
 assert.equal(linksFor(roster.members[2],good).cf,'sample_42')
 await run('3',request('sync',{oj:'cf'}),async(oj,h)=>{assert.equal(h,'sample_42');return {rows:[]}})
 await assert.rejects(run('4',request('bind',{oj:'cf',handle:'SAMPLE_42'})))
 await assert.rejects(run('4',request('unlink',{oj:'cf',ticket:claim.id})))
 await run('3',request('unlink',{oj:'cf',ticket:claim.id}))
 await assert.rejects(run('2',request('review',{ticket:claim.id,accept:true})))
 await assert.rejects(run('3',request('sync',{oj:'cf'})))
})
test('threads use the authenticated author, replies stop at moderator lock',async()=>{
 const run=box(),post=request('topic',{title:'Question',body:'abc',section:'题目讨论',problem:'O1001'})
 await assert.rejects(run('3',request('topic',{...post.p,by:'2'})))
 await run('3',post)
 const reply=await run('4',request('reply',{topic:post.id,body:'ok'}))
 assert.equal(reply.topics[post.id].replies[0].by,'4')
 const lock=request('lockTopic',{topic:post.id,locked:true})
 await assert.rejects(run('3',lock));await run('1',lock)
 await assert.rejects(run('4',request('reply',{topic:post.id,body:'late'})))
})
test('only staff can publish scheduled group practice, task list must be unique',async()=>{
 const run=box(),event=request('event',{title:'Round 1',duration:90,start:Date.now(),tasks:['O1001','O1002']})
 await assert.rejects(run('3',event))
 await assert.rejects(run('2',request('event',{...event.p,tasks:['A','A']})))
 const s=await run('2',event)
 assert.equal(s.events[event.id].duration,90)
})
