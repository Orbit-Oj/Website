// Server-only authenticated read model. No browser-supplied repository, ref, URL, or credentials.
const repos = ['Users', 'Database', 'Submissions'];
const apiRoot = 'https://api.github.com';
const repoFile = /^catalog\/(?:at|cf|lg|ybt)-\d{1,5}\.json\.gz$|^catalog\/text\/(?:at|cf|lg|ybt)-[a-f0-9]{2}\.json\.gz$|^problems\/(?:ccf|papers)\/[a-zA-Z0-9_-]{1,120}\.pdf$/;
const rank = {member:0,admin:1,owner:2};
const platform = ['cf','at','lg','ybt'];
const idFormat = /^[1-9]\d{0,18}$/;
const nameFormat = /^[a-zA-Z0-9_-]{1,100}$/;
const gatewayEncoder = new TextEncoder();
const selected = new WeakMap();
const gatewayHeaders = {'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'};
export const gatewayEnabled = env => env.ORBIT_GATEWAY === 'read-only-v1';
function configured(env) {
  return typeof env.ORBIT_READ_APP_CLIENT_ID==='string' && /^[A-Za-z0-9]{6,80}$/.test(env.ORBIT_READ_APP_CLIENT_ID) &&
    typeof env.ORBIT_READ_INSTALLATION_ID==='string' && idFormat.test(env.ORBIT_READ_INSTALLATION_ID) && (typeof env.ORBIT_READ_APP_PKCS8==='string'||typeof env.ORBIT_READ_APP_PKCS8_B64==='string');
}
function url64(bytes) {
  let raw=''; for(const b of bytes) raw+=String.fromCharCode(b);
  return btoa(raw).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
}
async function installationAssertion(env) {
  // Standard GitHub App JWT, signed with a server-only PKCS#8 key via Web Crypto.
  const pem=env.ORBIT_READ_APP_PKCS8 ?? ('-----BEGIN PRIVATE KEY-----\n'+env.ORBIT_READ_APP_PKCS8_B64+'\n-----END PRIVATE KEY-----');
  const match=pem.trim().match(/^-----BEGIN PRIVATE KEY-----\s+([A-Za-z0-9+/=\s]+)-----END PRIVATE KEY-----$/);
  if(!match) throw Error('read App key format');
  const key=await crypto.subtle.importKey('pkcs8',Uint8Array.from(atob(match[1].replace(/\s/g,'')), c=>c.charCodeAt(0)),{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign']);
  const n=Math.floor(Date.now()/1000), encode=x=>url64(gatewayEncoder.encode(JSON.stringify(x)));
  const body=encode({alg:'RS256',typ:'JWT'})+'.'+encode({iat:n-60,exp:n+300,iss:env.ORBIT_READ_APP_CLIENT_ID});
  return body+'.'+url64(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key,gatewayEncoder.encode(body))));
}
function upstream(path, bearer, headers={}, options={}) {
  return fetch(apiRoot+path,{...options,headers:{'X-GitHub-Api-Version':'2022-11-28','User-Agent':'orbit-oj-read-gateway',Authorization:'Bearer '+bearer,...headers},redirect:'manual',signal:AbortSignal.timeout(12000)});
}
async function boundedJSON(res,max) {
  if(!res.ok || !res.body || Number(res.headers.get('Content-Length'))>max) throw Error('upstream unavailable');
  const reader=res.body.getReader(), chunks=[]; let size=0;
  try {while(true) {const r=await reader.read();if(r.done) break;size+=r.value.length;if(size>max)throw Error('response too large');chunks.push(r.value);}}
  catch(err) {await reader.cancel();throw err;}
  finally {reader.releaseLock();}
  const result=new Uint8Array(size);let offset=0;
  for(const part of chunks) {result.set(part,offset);offset+=part.length;}
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(result));
}
async function tokenFor(env) {
  if(!configured(env)) throw Error('read App not configured');
  let entry=selected.get(env);
  if(!entry) {entry={};selected.set(env,entry);}
  if(entry.token && Date.now()+60000<entry.expires) return entry.token;
  // Cache only the short-lived scoped bearer, never asynchronous I/O objects from another request.
  const assertion=await installationAssertion(env);
  const res=await upstream('/app/installations/'+env.ORBIT_READ_INSTALLATION_ID+'/access_tokens',assertion,
    {Accept:'application/vnd.github+json','Content-Type':'application/json'},
    {method:'POST',body:JSON.stringify({repositories:repos,permissions:{contents:'read'}})});
  const {token,expires_at,permissions,repositories,repository_selection}=await boundedJSON(res,512*1024);
  const expires=Date.parse(expires_at), allowed=new Set(repos.map(x=>'orbit-oj/'+x.toLowerCase()));
  // Installation tokens are opaque; validate only safe bearer transport, not their format or legacy length.
  if(typeof token!=='string' || !/^[A-Za-z0-9._~+/-]{1,4096}={0,4}$/.test(token) || !Number.isFinite(expires) || expires<=Date.now() ||
    permissions?.contents!=='read' || !Object.entries(permissions).every(([k,v])=>['contents','metadata'].includes(k)&&v==='read') ||
    repository_selection!=='selected' || !Array.isArray(repositories) || repositories.length!==allowed.size ||
    repositories.some(r=>r?.private!==true || typeof r.full_name!=='string' || !allowed.delete(r.full_name.toLowerCase())) || allowed.size) throw Error('installation scope mismatch');
  entry.token=token;entry.expires=expires;return token;
}
function validGatewayRead(repo,path) {
  return (repo==='Users'&&path==='members.json')||(repo==='Submissions'&&path==='data/state.json')||
    (repo==='Database'&&(path==='index.json'||repoFile.test(path)));
}
async function readFile(env,repo,path) {
  if(!validGatewayRead(repo,path)) throw Error('unapproved read');
  return upstream('/repos/Orbit-Oj/'+repo+'/contents/'+path+'?ref=main',await tokenFor(env),{Accept:'application/vnd.github.raw+json'});
}
const mapFields=(object,keys)=>Object.fromEntries(keys.filter(k=>Object.hasOwn(object,k)).map(k=>[k,object[k]]));
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const objects=x=>plain(x)?Object.entries(x).filter(([,v])=>plain(v)):[];
const finalRole=(a,b)=>Object.hasOwn(rank,a)&&Object.hasOwn(rank,b)?(rank[a]<=rank[b]?a:b):null;
const rolesByName = ['member','admin','owner'];
function validateRoster(raw) {
  if(!Array.isArray(raw?.members)) throw Error('malformed roster');
  const members=new Map();
  for(const m of raw.members) {
    if(!plain(m) || typeof m.id!=='string' || !idFormat.test(m.id) || typeof m.login!=='string' || !nameFormat.test(m.login) || !rolesByName.includes(m.role) || members.has(m.id)) throw Error('malformed roster');
    members.set(m.id,m);
  }
  return members;
}
async function canonicalRoster(env) {
  // Fresh checks ensure canonical removal applies independently of the D1 role.
  return validateRoster(await boundedJSON(await readFile(env,'Users','members.json'),256*1024));
}
export async function readWriterRoster(env){return {members:[...(await canonicalRoster(env)).values()]};}
export async function canonicalMember(env,id,d1Role) {
  const all=await canonicalRoster(env), canonical=all.get(String(id));
  const role=canonical?.active!==false&&canonical?.active!==0?finalRole(d1Role,canonical?.role):null;
  return role ? {...canonical,role} : null;
}
function validLink(oj,link) {
  return typeof link==='string' && ({cf:/^[\w.-]{1,32}$/,at:/^[A-Za-z0-9_]{1,32}$/,lg:/^[1-9]\d{0,14}$/,ybt:/^Uid[1-9]\d{0,14}$/})[oj].test(link);
}
function accountLinks(actor,state) {
  const links={};
  for(const oj of platform) {
    const b=state.bindings?.[actor.id+':'+oj];
    const val=b ? b.status==='approved'&&b.by===actor.id&&b.oj===oj&&(oj!=='ybt'||b.ownershipVerified===true)&&b.handle : oj!=='ybt'&&actor.links?.[oj];
    if(validLink(oj,val)) links[oj]=val;
  }
  return links;
}
export function projectRecords(state,actor) {
  const links=accountLinks(actor,state);
  // Keep existing private histories private. Locally synced YBT metadata is shared with members; never return source.
  const own=r=>platform.includes(r.oj)&&typeof r.handle==='string'&&typeof links[r.oj]==='string'&&links[r.oj].toLowerCase()===r.handle.toLowerCase();
  const fields=['key','oj','by','handle','task','language','result','visibility','rev','time','score','url','origin','correctedBy','updated'];
  const filter=(x,allow,keys)=>Object.fromEntries(objects(x).filter(([k,v])=>allow(v,k)).map(([k,v])=>[k,mapFields(v,keys)]));
  const records = filter(state.records,r=>own(r)||r.oj==='orbit'&&r.visibility==='group'||r.oj==='ybt'&&['query','ybt-session'].includes(r.origin),fields);
  for(const [k,r] of Object.entries(records)){
    const points=state.records[k]?.points;
    if(r.oj==='ybt'&&Array.isArray(points)&&points.length<=100)
      r.points=points.filter(p=>plain(p)&&Number.isSafeInteger(p.index)&&typeof p.result==='string'&&p.result.length<=32&&
        [p.memoryKb,p.timeMs].every(n=>n===null||Number.isSafeInteger(n)&&n>=0)).map(p=>mapFields(p,['index','result','memoryKb','timeMs']));
  }
  const sync = filter(state.sync,own,['at','handle','oj','next','count']);
  const practice = filter(state.practice,(p,k)=>k===actor.id+':lg'&&links.lg===p.handle,['handle','passed','attempted','at','origin']);
  const bindings=filter(state.bindings,b=>b.by===actor.id||(actor.role!=='member'&&b.status==='pending'),['id','by','oj','handle','status','at','reviewer','reviewed','ownershipVerified','manualRequested']);
  const events=filter(state.events,()=>true,['id','title','start','duration','tasks','by','at']);
  const topics=filter(state.topics,()=>true,['id','title','body','section','problem','by','at','last','locked']);
  for(const [k,v] of Object.entries(topics)) {
    v.replies=Array.isArray(state.topics[k].replies)?state.topics[k].replies.filter(plain).map(x=>mapFields(x,['id','body','by','at'])):[];
  }
  return {records,sync,done:{},bindings,events,topics,practice};
}
const stateFor=async env=>boundedJSON(await readFile(env,'Submissions','data/state.json'),6*1024*1024);
const routes = new Set(['/api/oj/profile','/api/oj/catalog','/api/oj/records']);
const routePrefix='/api/oj/catalog-file/';
const gatewayJson=(status,body)=>Response.json(body,{status,headers:gatewayHeaders});
export const gatewayRoute = p=>p.startsWith('/api/oj/');
export async function serveGateway(req,env,u,session,{previewState=null,runtimeRoster=null,noLegacyState=false,profileCapabilities=null,localRoles=false}={}) {
  const path=u.pathname, file=path.startsWith(routePrefix)?path.slice(routePrefix.length):null;
  if(!gatewayEnabled(env)||u.search||(!routes.has(path)&&!(file&&repoFile.test(file)))) return gatewayJson(404,{error:'not_found'});
  if(req.method!=='GET') return new Response(null,{status:405,headers:{...gatewayHeaders,Allow:'GET'}});
  if(req.headers.get('Sec-Fetch-Site')==='cross-site') return gatewayJson(403,{error:'origin'});
  const roster=runtimeRoster?validateRoster(await runtimeRoster()):await canonicalRoster(env), canonical=roster.get(String(session.github_id));
  const role=canonical?.active!==false&&canonical?.active!==0?finalRole(session.role,canonical?.role):null;
  if(!role) return gatewayJson(403,{error:'not_invited'});
  const staging=previewState&&(path==='/api/oj/profile'||path==='/api/oj/records')?await previewState(path):null;
  if(previewState&&(path==='/api/oj/profile'||path==='/api/oj/records')&&!staging) return gatewayJson(403,{error:'not_invited'});
  const effectiveRole=staging?finalRole(role,staging.role):role;
  if(!effectiveRole) return gatewayJson(403,{error:'not_invited'});
  const actor={...canonical,login:runtimeRoster?canonical.login:session.login,role:effectiveRole};
  const loadState=()=>{if(staging)return staging.state;if(noLegacyState)throw Error('Clean state not available');return stateFor(env);};
  if(path==='/api/oj/profile') {
    const [state,result]=await Promise.all([loadState(),env.DB.prepare('SELECT github_id,role FROM orbit_v2_members WHERE active=1').all()]);
    const members=result.results.map(d=>{
      const c=roster.get(String(d.github_id));
      const r=c?.active!==false&&c?.active!==0?(localRoles&&d.role==='member'&&c?.role==='admin'?'admin':finalRole(d.role,c?.role)):null;
      return r?{id:c.id,login:c.login,role:r}:null;
    }).filter(Boolean);
    return gatewayJson(200,{me:{id:actor.id,login:actor.login,role:effectiveRole,links:accountLinks(actor,state)},roster:{members},
      ...(profileCapabilities?{capabilities:profileCapabilities(actor)}:{})});
  }
  if(path==='/api/oj/records') return gatewayJson(200,projectRecords(await loadState(),actor));
  if(path==='/api/oj/catalog') return gatewayJson(200,await boundedJSON(await readFile(env,'Database','index.json'),6*1024*1024));
  const r=await readFile(env,'Database',file);
  if(r.status===404) return gatewayJson(404,{error:'not_found'});
  if(!r.ok||!r.body) throw Error('catalog unavailable');
  return new Response(r.body,{headers:{...gatewayHeaders,'Content-Type':'application/octet-stream','Content-Disposition':'attachment'}});
}
