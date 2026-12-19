import {b64,enc,isId} from '../../lib/core.mjs';

const allowed = new Set(['Submissions','Mail']);
const oid = value => typeof value==='string'&&/^[a-f0-9]{40}$/.test(value);
const ref = '/git/ref/heads/main';
const refUpdate = '/git/refs/heads/main';
const resource = repo => {
  if(!allowed.has(repo)) throw new Error('Unapproved write repository');
  return 'https://api.github.com/repos/Orbit-Oj/'+repo;
};
const safePath=(scope,p)=>{
  if(p==='data/state.json')return true;
  if(/^audit\/[0-9a-f-]{36}\.json$/.test(p))return isId(p.slice(6,-5));
  if(scope==='Submissions')return /^code\/[0-9a-f-]{36}\.txt$/.test(p)&&isId(p.slice(5,-4));
  return /^mail\/letters\/[a-f0-9-]{36}\.json$/.test(p)||/^mail\/users\/[1-9]\d{0,18}\/(?:[1-9]\d{0,18}|g-[a-f0-9-]{36})\/index\.json$/.test(p);
};

// Not publicly routed. getToken must supply a short-lived, per-repo server token.
// readRoster and mailGrants are server-authoritative integrations, never request inputs.
export function createGithubWriteStorage({getToken,readRoster,mailGrants,fetcher=fetch}){
  async function call(repo,token,path,options={}){
    const headers={
      Accept:options.raw?'application/vnd.github.raw+json':'application/vnd.github+json',
      Authorization:'Bearer '+token,'X-GitHub-Api-Version':'2022-11-28','User-Agent':'orbit-oj-server-writer',
    };
    if(options.body!==undefined)headers['Content-Type']='application/json';
    return fetcher(resource(repo)+path,{method:options.method??'GET',headers,body:options.body===undefined?undefined:JSON.stringify(options.body),
      redirect:'manual',signal:AbortSignal.timeout(12000)});
  }
  async function json(repo,token,path,options={}){
    const r=await call(repo,token,path,options);
    if(!r.ok)throw new Error('Writer service dependency failed');
    return r.json();
  }
  async function head(repo,token){
    const r=await json(repo,token,ref);
    if(r.ref!=='refs/heads/main'||r.object?.type!=='commit'||!oid(r.object.sha))throw new Error('Invalid branch ref');
    return r.object.sha;
  }
  async function snapshot(repo){
    resource(repo);
    const token=await getToken(repo,'read');
    if(!token)throw new Error('Writer read scope not configured');
    const tip=await head(repo,token);
    const [state,canonical,scoped,mailAllowedIds]=await Promise.all([
      json(repo,token,'/contents/data/state.json?ref='+tip,{raw:true}),
      readRoster(),
      json(repo,token,'/contents/members.json?ref='+tip,{raw:true}),
      repo==='Mail'?mailGrants():[],
    ]);
    // Keep the existing worker's committed membership gate at the identical
    // branch head. Its changes invalidate the compare-and-write operation.
    if(!Array.isArray(canonical?.members)||!Array.isArray(scoped?.members))throw new Error('Membership state invalid');
    const order=['member','admin','owner'];
    const roster={members:canonical.members.flatMap(row=>{
      if(!row||typeof row.id!=='string'||!order.includes(row.role)||
          canonical.members.filter(m=>m?.id===row.id).length!==1)return [];
      const own=scoped.members.filter(m=>m?.id===row.id);
      if(own.length!==1||!order.includes(own[0].role))return [];
      return [{...row,role:order[Math.min(order.indexOf(row.role),order.indexOf(own[0].role))]}];
    })};
    return {head:tip,state,roster,mailAllowedIds};
  }
  async function compareAndWrite(repo,expected,files){
    resource(repo);
    if(!oid(expected)||!files||Object.getPrototypeOf(files)!==Object.prototype)throw new Error('Invalid writer input');
    const entries=Object.entries(files);
    if(!Object.hasOwn(files,'data/state.json')||entries.length>48||!entries.every(([p,v])=>safePath(repo,p)&&typeof v==='string'))throw new Error('Invalid writer paths');
    const token=await getToken(repo,'write');
    if(!token)throw new Error('Writer write scope not configured');
    if(await head(repo,token)!==expected)return false;
    const commit=await json(repo,token,'/git/commits/'+expected);
    if(commit.sha!==expected||!oid(commit.tree?.sha))throw new Error('Invalid parent commit');
    const tree=[];
    for(const [path,value] of entries){
      const blob=await json(repo,token,'/git/blobs',{method:'POST',body:{content:b64(enc.encode(value)),encoding:'base64'}});
      if(!oid(blob.sha))throw new Error('Invalid blob result');
      tree.push({path,mode:'100644',type:'blob',sha:blob.sha});
    }
    const nextTree=await json(repo,token,'/git/trees',{method:'POST',body:{base_tree:commit.tree.sha,tree}});
    if(!oid(nextTree.sha))throw new Error('Invalid tree result');
    // Server only ever creates commits with exactly one parent: the verified prior head.
    const next=await json(repo,token,'/git/commits',{method:'POST',body:{message:'Orbit OJ authenticated request',tree:nextTree.sha,parents:[expected]}});
    if(!oid(next.sha))throw new Error('Invalid commit result');
    const r=await call(repo,token,refUpdate,{method:'PATCH',body:{sha:next.sha,force:false}});
    if(r.ok){
      const updated=await r.json();
      if(updated.ref!=='refs/heads/main'||updated.object?.sha!==next.sha)throw new Error('Writer result not verified');
      return true;
    }
    if([409,422].includes(r.status)&&await head(repo,token)!==expected)return false;
    throw new Error('Writer update rejected');
  }
  return {snapshot,compareAndWrite};
}
