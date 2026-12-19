import {isId} from '../../lib/core.mjs';
// Private, synthetic exercise data in D1. Never seeded from production letters
// or source archives. State and derived files are committed in one SQL CAS.
const scopes=new Set(['Submissions','Mail']);
const oid=value=>typeof value==='string'&&/^[a-f0-9]{40}$/.test(value);
const revision=()=>Array.from(crypto.getRandomValues(new Uint8Array(20)),b=>b.toString(16).padStart(2,'0')).join('');
const plain=x=>x!==null&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype;
const max=768*1024;
const sizes=new TextEncoder();
const branchPath=(scope,p)=>{
  if(p==='data/state.json')return true;
  if(p.startsWith('audit/')&&p.endsWith('.json'))return isId(p.slice(6,-5));
  if(scope==='Submissions')return p.startsWith('code/')&&p.endsWith('.txt')&&isId(p.slice(5,-4));
  if(p.startsWith('mail/letters/')&&p.endsWith('.json'))return isId(p.slice(13,-5));
  return /^mail\/users\/[1-9]\d{0,18}\/(?:[1-9]\d{0,18}|g-[a-f0-9-]{36})\/index\.json$/.test(p);
};
export function createD1PreviewStorage({db,readRoster,mailGrants}){
  async function row(scope){
    if(!scopes.has(scope))throw Error('Invalid preview scope');
    const r=await db.prepare('SELECT revision,state,files FROM orbit_v2_preview_data WHERE scope=?').bind(scope).first();
    if(!r||!oid(r.revision))throw Error('Missing preview fixture');
    const state=JSON.parse(r.state),files=JSON.parse(r.files);
    if(!plain(state)||!plain(state.done)||!plain(files))throw Error('Invalid preview fixture');
    return {head:r.revision,state,files};
  }
  async function snapshot(scope){
    const [r,roster,mailAllowedIds]=await Promise.all([row(scope),readRoster(),scope==='Mail'?mailGrants():[]]);
    if(!Array.isArray(roster?.members))throw Error('Missing roster');
    return {head:r.head,state:r.state,roster,mailAllowedIds};
  }
  async function compareAndWrite(scope,head,files){
    if(!oid(head)||!plain(files)||typeof files['data/state.json']!=='string')throw Error('Invalid preview mutation');
    const entries=Object.entries(files);
    if(entries.length>48||entries.some(([p,v])=>!branchPath(scope,p)||typeof v!=='string'))throw Error('Invalid preview path');
    const r=await row(scope);
    if(r.head!==head)return false;
    const final=JSON.stringify({...r.files,...Object.fromEntries(entries.filter(([p])=>p!=='data/state.json'))});
    const state=files['data/state.json'];
    if(sizes.encode(state).length+sizes.encode(final).length>max)throw Error('Preview capacity reached');
    const update=await db.prepare('UPDATE orbit_v2_preview_data SET revision=?,state=?,files=? WHERE scope=? AND revision=?')
      .bind(revision(),state,final,scope,head).run();
    return update.meta?.changes===1;
  }
  async function readMailLetter(head,id){
    if(!oid(head)||!isId(id))throw Error('Invalid preview letter request');
    const r=await row('Mail');
    if(r.head!==head)throw Error('Mail updated, retry');
    const p='mail/letters/'+id+'.json';
    if(!Object.hasOwn(r.files,p)||typeof r.files[p]!=='string')throw Error('Missing letter');
    return JSON.parse(r.files[p]);
  }
  return {snapshot,compareAndWrite,readMailLetter};
}
