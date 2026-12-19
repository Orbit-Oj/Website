// Fixed draft repositories, never the default branch. Credentials live in the
// Worker, not its static bundle inputs or any client response.
import {createGithubWriteStorage} from './github-write-storage.mjs';
import {readWriterRoster} from '../gateway.mjs';
import {createD1PreviewStorage} from './preview-d1.mjs';
import {createD1DurableStorage} from './clean-durable.mjs';
const roleList=new Set(['member','admin','owner']);
const id=/^[1-9]\d{0,18}$/;
const branch='auth-v2-write-preview';
const repos={Submissions:'ORBIT_SUBMISSIONS_APP',Mail:'ORBIT_MAIL_APP'};
const cache=new WeakMap();
const enc=new TextEncoder();
const url64=b=>btoa(String.fromCharCode(...b)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
const code=x=>url64(enc.encode(JSON.stringify(x)));
const bearer=/^[A-Za-z0-9._~+/-]{1,4096}={0,4}$/;

export const previewBackendReady=(env,repo)=>{
  if(!Object.hasOwn(repos,repo)) return false;
  if(['d1','d1-durable'].includes(env.ORBIT_PREVIEW_STORAGE))return !!env.DB;
  if(env.ORBIT_PREVIEW_STORAGE!=='github-draft')return false;
  const p=repos[repo];
  return /^[A-Za-z0-9]{6,80}$/.test(env[p+'_CLIENT_ID']??'')&&id.test(env[p+'_INSTALLATION_ID']??'')
    &&typeof env[p+'_PKCS8_B64']==='string'&&env[p+'_PKCS8_B64'].length>100;
};
export function configuredMailIds(env){
  const raw=env.ORBIT_PREVIEW_MAIL_IDS;
  if(typeof raw!=='string'||raw.length>2000)return [];
  const all=raw.split(',').map(x=>x.trim());
  return all.every(x=>id.test(x))&&new Set(all).size===all.length?all:[];
}
async function scopedToken(env,repo,mode,fetcher){
  if(!['read','write'].includes(mode)||!previewBackendReady(env,repo)||env.ORBIT_PREVIEW_STORAGE!=='github-draft')
    throw Error('Preview writer unavailable');
  const p=repos[repo], content=mode, k=repo+':'+mode;
  let tokens=cache.get(env); if(!tokens){tokens=new Map();cache.set(env,tokens);}
  const prior=tokens.get(k); if(prior?.until>Date.now()+60000)return prior.value;
  const key64=env[p+'_PKCS8_B64'];
  if(!/^[A-Za-z0-9+/]{100,8192}={0,2}$/.test(key64))throw Error('Invalid app key');
  const key=await crypto.subtle.importKey('pkcs8',Uint8Array.from(atob(key64),c=>c.charCodeAt(0)),{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign']);
  const now=Math.floor(Date.now()/1000);
  const claims=code({alg:'RS256',typ:'JWT'})+'.'+code({iat:now-60,exp:now+300,iss:env[p+'_CLIENT_ID']});
  const signature=url64(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key,enc.encode(claims))));
  const res=await fetcher('https://api.github.com/app/installations/'+env[p+'_INSTALLATION_ID']+'/access_tokens',{
    method:'POST',redirect:'manual',signal:AbortSignal.timeout(12000),
    headers:{Accept:'application/vnd.github+json','Content-Type':'application/json','User-Agent':'orbit-oj-preview','X-GitHub-Api-Version':'2022-11-28',Authorization:'Bearer '+claims+'.'+signature},
    body:JSON.stringify({repositories:[repo],permissions:{contents:content}}),
  });
  if(res.status!==201 || Number(res.headers.get('Content-Length'))>128*1024)throw Error('Install token unavailable');
  const raw=await res.text();
  if(raw.length>128*1024)throw Error('Invalid install response');
  const d=JSON.parse(raw), until=Date.parse(d.expires_at), perms=d.permissions, rs=d.repositories;
  if(!Number.isFinite(until)||until<=Date.now()||until>Date.now()+3700000||typeof d.token!=='string'||!bearer.test(d.token)||
    perms?.contents!==content||Object.entries(perms).some(([x,v])=>x!=='contents'&&(x!=='metadata'||v!=='read'))||
    d.repository_selection!=='selected'||rs?.length!==1||rs[0]?.private!==true||rs[0]?.full_name?.toLowerCase()!=='orbit-oj/'+repo.toLowerCase())
    throw Error('Install permission mismatch');
  tokens.set(k,{until,value:d.token});return d.token;
}
function canonical(env){
  return async()=>{
    const r=await readWriterRoster(env);
    return {members:r.members.filter(m=>m.active!==false&&m.active!==0&&roleList.has(m.role))};
  };
}
export function createPreviewWriteStorage(env,{fetcher=fetch,readRoster=canonical(env),session=null,memberPolicy=false,
    mailGrants=async()=>configuredMailIds(env)}={}){
  if(env.ORBIT_PREVIEW_STORAGE==='d1-durable')return createD1DurableStorage({db:env.DB,readRoster,mailGrants,session,memberPolicy});
  if(env.ORBIT_PREVIEW_STORAGE==='d1')return createD1PreviewStorage({db:env.DB,readRoster,mailGrants});
  if(env.ORBIT_PREVIEW_STORAGE!=='github-draft')throw Error('Preview storage disabled');
  return createGithubWriteStorage({
    branch, fetcher,readRoster,mailGrants,
    getToken:(repo,mode)=>scopedToken(env,repo,mode,fetcher),
  });
}
