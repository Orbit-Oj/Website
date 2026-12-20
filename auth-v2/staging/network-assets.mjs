// Only the GitHub public avatar CDN is proxied. The browser cannot choose another origin,
// and its cookies, IP headers and authorization are never passed to the upstream.
export const publicAvatarPath=/^\/public-github-avatar\/([1-9]\d{0,18})$/
const formats=new Set(['image/png','image/jpeg','image/webp','image/gif','image/avif']);
const maxAvatar=192*1024;
export async function publicGithubAvatar(req,u,headers,fetcher=fetch){
  const id=publicAvatarPath.exec(u.pathname)?.[1];
  if(!id||u.search)return new Response(null,{status:404,headers});
  if(req.method!=='GET'&&req.method!=='HEAD')return new Response(null,{status:405,headers:{...headers,Allow:'GET, HEAD'}});
  try {
    const upstream=await fetcher('https://avatars.githubusercontent.com/u/'+id+'?s=80',{
      method:req.method,redirect:'error',credentials:'omit',signal:AbortSignal.timeout(3000),
      headers:{Accept:'image/png, image/webp, image/jpeg, image/gif, image/avif'},
      cf:{cacheEverything:true,cacheTtlByStatus:{'200-299':86400,'300-499':0,'500-599':0}}
    });
    const type=upstream.headers.get('Content-Type')?.toLowerCase().split(';')[0].trim();
    if(upstream.status!==200||!formats.has(type)||Number(upstream.headers.get('Content-Length'))>maxAvatar)throw Error('avatar');
    let payload=null;
    if(req.method==='GET'){
      const reader=upstream.body?.getReader();
      if(!reader)throw Error('avatar');
      payload=new Uint8Array(maxAvatar); let n=0;
      try{
        while(true){
          const {value,done}=await reader.read();
          if(done)break;
          if(n+value.length>maxAvatar){await reader.cancel();throw Error('avatar size')}
          payload.set(value,n);n+=value.length;
        }
      }finally{reader.releaseLock()}
      if(!n)throw Error('empty avatar');
      payload=payload.subarray(0,n);
    }
    return new Response(payload,{headers:{...headers,'Content-Type':type,'Cache-Control':'public, max-age=86400, stale-while-revalidate=43200','Cross-Origin-Resource-Policy':'same-origin'}});
  }catch{return new Response(null,{status:404,headers})}
}
