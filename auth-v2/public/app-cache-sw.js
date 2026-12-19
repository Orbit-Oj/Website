/* Orbit OJ public application shell only. Never intercept authentication, data,
   or write routes. The compiled digest pins the exact static shell in this release. */
'use strict';
const prefix='orbit-oauth-public-shell/';
const digest='ORBIT_STATIC_SHELL_SHA256';
const bucket=prefix+digest;
const publicPath='/app-shell.html';
const shellURL=new URL(publicPath,self.location.origin).href;
async function warm(){
  const response=await fetch(shellURL,{credentials:'omit',cache:'reload',redirect:'error',signal:AbortSignal.timeout(15000)});
  if(!response.ok||response.headers.get('X-Orbit-Public-Shell')!=='v1'||
      !/^text\/html\b/i.test(response.headers.get('Content-Type')??''))throw Error('Missing public app shell');
  const bytes=await response.arrayBuffer();
  if(bytes.byteLength>1500000)throw Error('Invalid public app shell size');
  const actual=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
  if(actual!==digest)throw Error('Public app shell version changed');
  const headers=new Headers(response.headers);
  headers.delete('Content-Encoding');headers.delete('Content-Length');headers.delete('Set-Cookie');
  const cache=await caches.open(bucket);
  await cache.put(shellURL,new Response(bytes,{headers}));
}
self.addEventListener('install',event=>event.waitUntil(warm().then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const key of await caches.keys())if(key.startsWith(prefix)&&key!==bucket)await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  const request=event.request,u=new URL(request.url);
  if(u.origin!==self.location.origin||u.pathname!=='/app'||u.search||
     request.method!=='GET'||request.mode!=='navigate')return;
  event.respondWith((async()=>{
    try{
      const cached=await (await caches.open(bucket)).match(shellURL);
      if(cached)return cached;
    }catch{/* Storage disabled: continue to the real app route. */}
    return fetch(request);
  })());
});
