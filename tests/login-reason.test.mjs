import test from 'node:test'
import assert from 'node:assert/strict'
import {signIn} from '../lib/github.mjs'

test('login distinguishes unreadable roster, missing member, and missing private repo access',async t=>{
  const original=globalThis.fetch
  const headers={'Content-Type':'application/json'}
  let mode='roster404'
  globalThis.fetch=async input=>{
    const route=new URL(input).pathname
    if(route==='/user')return Response.json({id:42},{status:mode==='expired'?401:200})
    if(route==='/repos/Orbit-Oj/Users/contents/members.json'){
      if(mode==='roster404')return new Response('',{status:404})
      if(mode==='rate')return new Response('',{status:403,headers:{'X-RateLimit-Remaining':'0'}})
      return new Response(JSON.stringify({members:mode==='missing'?[]:[{id:'42',role:'member',login:'fixture'}]}),{headers})
    }
    const repo=route.split('/').at(-1)
    if(['Users','Submissions','Database'].includes(repo))return Response.json({private:true,full_name:'Orbit-Oj/'+repo,permissions:{push:false}},{status:repo==='Database'?404:200})
    throw Error('Unexpected fixture request '+route)
  }
  t.after(()=>{globalThis.fetch=original})
  await assert.rejects(signIn('fixture'),e=>e.status===404&&e.loginAccess&&/无法读取 Users 成员名单.*Token 已获批/.test(e.message))
  mode='missing'
  await assert.rejects(signIn('fixture'),e=>e.loginAccess&&/尚未完成注册/.test(e.message))
  mode='missingRepo'
  await assert.rejects(signIn('fixture'),e=>e.status===404&&e.loginAccess&&/无法读取 Database 仓库/.test(e.message))
  mode='expired'
  await assert.rejects(signIn('fixture'),e=>e.status===401&&!e.loginAccess&&/凭证已失效/.test(e.message))
  mode='rate'
  await assert.rejects(signIn('fixture'),e=>e.status===403&&e.rateLimited&&!e.loginAccess)
})
