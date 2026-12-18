// Public app shell only. Never cache requests to GitHub API or message bodies.
const app=new URL('index.html',self.registration.scope).href
const bucket='orbit-oj-workbench-v1'
self.addEventListener('install',event=>event.waitUntil(caches.open(bucket).then(c=>c.add(app)).then(()=>self.skipWaiting())))
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()))
self.addEventListener('fetch',event=>{
  if(event.request.mode!=='navigate'||![app,self.registration.scope].includes(event.request.url))return
  event.respondWith((async()=>{
    const store=await caches.open(bucket)
    try{
      const response=await fetch(app,{cache:'no-cache'})
      if(!response.ok)throw Error('offline')
      await store.put(app,response.clone())
      return response
    }catch{return (await store.match(app))||Response.error()}
  })())
})
