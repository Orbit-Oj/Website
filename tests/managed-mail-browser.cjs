const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const {chromium}=require('playwright-core')
;(async()=>{
 const app=readFileSync(process.env.ORBIT_PREVIEW),host='https://orbit-auth-preview.test'
 const me={id:'42',login:'fixture-member',role:'member'}, peer={id:'43',login:'fixture-peer',role:'member'}
 const peerAvatar='https://avatars.githubusercontent.com/u/43?s=80'
 const avatarPixel=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR00AAAAASUVORK5CYII=','base64')
 const threadId='ccee8eaf-a481-4317-a2d9-8022ae096163', msgId='dfaa2aa2-a481-4317-a2d9-8022ae096164'
 const text='<img src=x onerror=alert(1)> synthetic'
 const date='2026-01-02T03:04:05.000Z', thread={id:threadId,participantIds:[me.id,peer.id],updatedAt:date}
 const browser=await chromium.launch({executablePath:process.env.CHROME,headless:true,args:['--no-sandbox']})
 try{
  for(const [width,managedMail,mailPreview] of [[360,true,false],[1280,true,true],[360,false,true]]){
   const context=await browser.newContext({viewport:{width,height:820},serviceWorkers:'block'})
   const sends=[],replies=[];let old=0,index=0,signedIn=true,deny=false,avatarHits=0
   await context.route('https://**/*',async r=>{
    const url=new URL(r.request().url()),path=url.pathname
    if(url.href===peerAvatar){
     avatarHits++;assert.equal(r.request().headers().referer,undefined)
     return width===360?r.fulfill({status:404}):r.fulfill({contentType:'image/png',body:avatarPixel})
    }
    if(url.origin!==host)return r.fulfill({status:404,body:''})
    if(path==='/app')return r.fulfill({contentType:'text/html',body:app})
    if(path==='/auth/logout'){signedIn=false;return r.fulfill({status:204,body:''})}
    if(path==='/api/oj/profile')return signedIn?r.fulfill({json:{me,roster:{members:[me,peer]},capabilities:{mailPreview,managedMail}}}):r.fulfill({status:401,body:''})
    if(path==='/api/me')return r.fulfill({json:{login:me.login,role:me.role,mailPreview,managedMail}})
    if(path==='/api/oj/records')return r.fulfill({json:{records:{}}})
    if(path==='/api/oj/mail'){old++;return r.fulfill({json:{keys:{},threads:{},done:{}}})}
    if(path==='/api/oj/managed-mail'&&managedMail){
     if(deny)return r.fulfill({status:404,json:{error:'not_found'}})
     if(r.request().method()==='POST'){
      const payload=r.request().postDataJSON()
      if(payload.thread){
       replies.push(payload)
       assert.equal(payload.thread,threadId)
       assert.equal(payload.text,'inline synthetic')
       if(replies.length===1)return r.fulfill({status:503,json:{error:'temporary'}})
       assert.deepEqual(payload,replies[0])
       return r.fulfill({json:{thread:threadId,id:payload.id}})
      }
      sends.push(payload)
      assert.deepEqual(payload.recipients,[peer.id])
      assert.equal(payload.text,text)
      assert.match(payload.id,/^[0-9a-f-]{36}$/)
      if(sends.length===1)return r.fulfill({status:503,json:{error:'temporary'}})
      assert.deepEqual(payload,sends[0])
      return r.fulfill({json:{thread:threadId,id:payload.id}})
     }
     if(url.searchParams.has('thread')){
      assert.equal(url.searchParams.get('thread'),threadId)
      const older=url.searchParams.has('before')
      if(older)assert.equal(url.searchParams.get('before'),'9')
      const messages=[{
       id:older?'ec003aa2-a481-4317-a2d9-8022ae096165':msgId,by:older?me.id:peer.id,at:date,text:older?'older synthetic':text
      }]
      if(!older&&replies.length>=2)messages.push({id:replies[0].id,by:me.id,at:date,text:'inline synthetic'})
      return r.fulfill({json:{thread,nextBefore:older?null:'9',messages}})
     }
     index++
     return r.fulfill({json:{threads:sends.length>=2?[thread]:[],recipients:[peer]}})
    }
    return r.fulfill({status:404,body:''})
   })
   const p=await context.newPage()
   p.setDefaultTimeout(7500)
   await p.goto(host+'/app')
   const nav=async section=>{
    await p.getByText('fixture-member',{exact:true}).first().waitFor({state:'attached'})
    if(width===360)await p.locator('[data-a="drawer"]:visible').click()
    await p.locator('#side .nav[data-a="nav:'+section+'"]').click()
   }
   await nav('mail')
   if(managedMail){
    await p.getByRole('heading',{name:'新版信箱',exact:true}).waitFor()
    await p.getByRole('button',{name:'写消息'}).click()
    assert.equal(old,0)
    await p.getByText(/服务器在提供收发功能时可解密正文/).last().waitFor()
    await p.getByRole('checkbox',{name:'fixture-peer'}).check()
    await p.getByRole('textbox',{name:'消息',exact:true}).fill(text)
    await p.getByRole('checkbox',{name:'我知道这条消息不是端到端加密'}).check()
    await p.getByRole('button',{name:'发送到新版信箱'}).click()
    await p.getByText('发送结果未确认，请重试同一条消息。',{exact:true}).waitFor()
    assert.equal(sends.length,1)
    await p.locator('dialog [data-a="close"]').click()
    await p.getByRole('button',{name:'重新确认发送'}).click()
    await p.getByRole('checkbox',{name:'我知道这条消息不是端到端加密'}).check()
    await p.getByRole('button',{name:'重试发送原消息'}).click()
    await p.locator('#view').getByText(text,{exact:true}).waitFor()
    const peerImage=p.locator('.mail-chat-feed img[src="'+peerAvatar+'"]')
    await peerImage.waitFor({state:'attached'})
    await p.waitForFunction(src=>[...document.querySelectorAll('.mail-chat-feed img')].some(img=>img.src===src&&img.complete),peerAvatar)
    assert.ok(avatarHits>0)
    if(width===360){
     assert.equal(await peerImage.isVisible(),false)
     assert.equal(await p.locator('.mail-chat-feed .mail-chat-avatar > span').first().innerText(),'F')
    }else{
     await peerImage.waitFor({state:'visible'})
     await p.locator('.mail-chat-list img[src="'+peerAvatar+'"]').waitFor({state:'visible'})
    }
    assert.equal(sends.length,2)
    assert.equal(await p.locator('.letter img').count(),0)
    const reader=p.getByRole('region',{name:'聊天区'})
    const side=p.getByRole('region',{name:'会话列表'})
    assert.equal(await reader.isVisible(),true)
    if(width===360){
     assert.equal(await side.isVisible(),false)
     await p.getByRole('button',{name:'‹ 会话',exact:true}).click()
     assert.equal(await side.isVisible(),true)
    }else{
     await p.waitForFunction(()=>{
      const list=document.querySelector('.mail-chat-sidebar'),room=document.querySelector('.mail-chat-room')
      return list?.offsetWidth>0&&room?.offsetWidth>0&&list.getBoundingClientRect().right<=room.getBoundingClientRect().left
     })
    }
    const finder=p.getByRole('searchbox',{name:'搜索会话'})
    await finder.fill('no such recipient')
    await p.getByText('没有匹配的会话。',{exact:true}).waitFor()
    await finder.fill('fixture-peer')
    await side.getByRole('button',{name:/fixture-peer/}).click()
    await p.locator('#view').getByText(text,{exact:true}).waitFor()
    await p.getByRole('button',{name:'加载更早消息'}).click()
    await p.getByText('older synthetic',{exact:true}).waitFor()
    const reply=p.getByRole('textbox',{name:'输入消息'})
    await reply.fill('inline synthetic')
    await reader.getByRole('checkbox',{name:/我知道这条消息/}).check()
    await reply.press('Control+Enter')
    await p.getByText('发送结果未确认，请重试同一条消息。',{exact:true}).waitFor()
    assert.equal(replies.length,1)
    await reader.getByRole('button',{name:'重试发送',exact:true}).click()
    await p.locator('.mail-chat-feed').getByText('inline synthetic',{exact:true}).waitFor()
    assert.equal(replies.length,2)
    assert.equal(await p.getByRole('textbox',{name:'输入消息'}).inputValue(),'')
    assert.ok(!(await p.evaluate(()=>JSON.stringify({...localStorage,...sessionStorage}))).includes('synthetic'))
    if(mailPreview){
     await p.getByRole('button',{name:'旧加密信箱',exact:true}).click()
     await p.getByRole('heading',{name:'旧加密信箱',exact:true}).waitFor()
     await p.getByRole('heading',{name:'没有旧信箱可解锁'}).waitFor()
     assert.equal(old,1)
     await p.getByRole('button',{name:'返回新版信箱'}).click()
     await p.locator('#view').getByText(text,{exact:true}).waitFor()
    }else{
     assert.equal(await p.getByRole('button',{name:'旧加密信箱',exact:true}).count(),0)
     assert.equal(old,0)
    }
    deny=true
    await p.getByRole('button',{name:'刷新新版信箱'}).click()
    await p.getByRole('heading',{name:'新版信箱暂不可用'}).waitFor()
    assert.equal(await p.locator('#view').getByText(text,{exact:true}).count(),0)
    assert.ok(index>=2)
   }else{
    await p.getByRole('heading',{name:'开通加密信箱'}).waitFor()
    assert.equal(await p.getByRole('heading',{name:'新版信箱',exact:true}).count(),0)
    assert.equal(old,1);assert.equal(index,0)
   }
   await context.close()
  }
  console.log('Managed mailbox desktop/mobile: privacy prompt, same-ID retry, escaped content, history pagination, old mailbox and feature-off path passed.')
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1})
