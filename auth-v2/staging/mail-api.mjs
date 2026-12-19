import { isId, member } from '../../lib/core.mjs';
import { readMyMailIndex, readMyMailLetter } from './mail-read-service.mjs';
import { executeOrbitWrite } from './write-service.mjs';

const indexPath = '/api/oj/mail';
const letterPrefix = indexPath + '/letters/';
const idPattern = /^[1-9]\d{0,18}$/;
const headPattern = /^[a-f0-9]{40}$/;
const threadPattern = /^[dg]-[a-f0-9-]{3,48}$/;
const limit = 44_990; // The existing serialized request contract caps raw JSON a little below 45 KB.
const utf8 = new TextDecoder('utf-8', { fatal: true });
const operations = new Set(['key', 'read', 'send']);
const privateHeaders = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'private, no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'Cross-Origin-Resource-Policy': 'same-origin'
};
const response = (status, data, headers) =>
  new Response(JSON.stringify(data), {status, headers: {...privateHeaders, ...headers}});
const fail = (status, error, headers) => response(status, {error}, headers);
const status = (status, error) => ({status, error});
const plain = o => !!o && Object.getPrototypeOf(o) === Object.prototype;
const exact = (o, keys) => plain(o) && Object.keys(o).length === keys.length && keys.every(k => Object.hasOwn(o,k));

function letterRoute(pathname) {
  if (!pathname.startsWith(letterPrefix)) return null;
  const [thread, id, ...extra] = pathname.slice(letterPrefix.length).split('/');
  return !extra.length && threadPattern.test(thread) && isId(id) ? {thread, id} : null;
}

export const mailRoute = pathname => pathname === indexPath || letterRoute(pathname) !== null;
const configured = ({enabled, storage, consumeQuota}) =>
  enabled === true && typeof storage?.snapshot === 'function' && typeof storage?.readMailLetter === 'function' &&
  typeof storage?.compareAndWrite === 'function' && typeof consumeQuota === 'function';

function eligible(s, id) {
  if (!s.mailAllowedIds.includes(id)) return false;
  try { member(s.roster,id); return true; } catch { return false; }
}

async function authorizedSnapshot(storage,id,options) {
  const snapshot = await storage.snapshot('Mail',options);
  if (!headPattern.test(snapshot?.head ?? '') || !Array.isArray(snapshot?.roster?.members) ||
      !Array.isArray(snapshot.mailAllowedIds) || !snapshot.mailAllowedIds.every(x=>typeof x==='string'&&idPattern.test(x)) ||
      !plain(snapshot.state?.threads) || !plain(snapshot.state?.keys) || !plain(snapshot.state?.done)) {
    throw new Error('Invalid Mail snapshot');
  }
  // Existing member() expects revoked entries to be absent; reject inactive and ambiguous rows.
  const source = snapshot.roster.members;
  const counts=new Map();
  for(const entry of source) counts.set(entry?.id,(counts.get(entry?.id)??0)+1);
  const members = source.filter(m=>m && m.active!==false && m.active!==0 &&
    typeof m.id==='string' && idPattern.test(m.id) && counts.get(m.id)===1);
  const s = {...snapshot, roster:{members}};
  return eligible(s,id) ? s : null;
}

// A best-effort flag for UI capability display. Never substitute this for per-request authorization.
export async function mailAvailable(options={}) {
  const {session,storage} = options;
  if (!configured(options) || typeof session?.id!=='string' || !idPattern.test(session.id)) return false;
  try { return Boolean(await authorizedSnapshot(storage,session.id)); } catch { return false; }
}

async function parseRequest(req) {
  if (!/^application\/json(?:\s*;\s*charset\s*=\s*utf-8)?$/i.test(req.headers.get('Content-Type') || '')) {
    return status(415,'expected_json');
  }
  const len = req.headers.get('Content-Length');
  if (len !== null && (!/^\d+$/.test(len) || Number(len)>limit)) return status(413,'request_too_large');
  if (!req.body) return status(400,'bad_request');
  const buf = new Uint8Array(limit);
  const reader = req.body.getReader();
  let offset = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      if (offset+part.value.byteLength>buf.length) {
        try { await reader.cancel(); } catch { /* No upstream request has started. */ }
        return status(413,'request_too_large');
      }
      buf.set(part.value,offset);
      offset+=part.value.byteLength;
    }
    const value = JSON.parse(utf8.decode(buf.subarray(0,offset)));
    if (!exact(value,['id','op','p']) || !isId(value.id) || !operations.has(value.op) || !plain(value.p)) return status(400,'bad_request');
    return {value};
  } catch { return status(400,'bad_request'); }
  finally { reader.releaseLock(); }
}

function participantsAllowed(snapshot, actor, request) {
  const {op,p}=request;
  if (op==='key') return exact(p,['pub']);
  if (op==='send') {
    // Match business rules before fetching or writing further. Eligibility applies to every recipient,
    // not just the sender or users that happened to have legacy public keys.
    return exact(p,['thread','ids','box']) && typeof p.thread==='string' && threadPattern.test(p.thread) &&
      Array.isArray(p.ids) && p.ids.length>=2 && p.ids.length<=16 && new Set(p.ids).size===p.ids.length &&
      p.ids.includes(actor) && p.ids.every(id=>typeof id==='string'&&idPattern.test(id)&&eligible(snapshot,id));
  }
  return exact(p,['thread','seq']) && typeof p.thread==='string' && threadPattern.test(p.thread) &&
    Object.hasOwn(snapshot.state.threads,p.thread) && Array.isArray(snapshot.state.threads[p.thread]?.ids) &&
    snapshot.state.threads[p.thread].ids.includes(actor);
}

/** options.session is server-verified against the OAuth cookie, D1 and canonical membership.
 * options.origin is the allowlisted HTTPS origin, never an Origin request header.
 * options.storage and options.consumeQuota are server-side dependencies. No browser input picks a scope,
 * branch, upstream URL, storage path, quota identity, or sender. Each read sees a single pinned snapshot.
 */
export async function serveMail(req, options={}) {
  const url = new URL(req.url);
  const letter = letterRoute(url.pathname);
  const index = url.pathname===indexPath;
  if ((!index&&!letter) || !configured(options)) return fail(404,'not_found');
  const {session,storage,consumeQuota,origin}=options;
  const method=req.method;
  if (method!=='GET' && (!index || method!=='POST')) return fail(405,'method',{Allow:index?'GET, POST':'GET'});
  const requestOrigin=req.headers.get('Origin');
  const site=req.headers.get('Sec-Fetch-Site');
  if (url.protocol!=='https:' || url.origin!==origin ||
      (site !== null && site!=='same-origin' && !(site==='none'&&method==='GET')) ||
      ((requestOrigin!==null||method==='POST')&&requestOrigin!==origin)) return fail(403,'origin');
  if (url.search) return fail(404,'not_found');
  if (typeof session?.id!=='string' || !idPattern.test(session.id)) return fail(401,'signed_out');
  try {
    const actor=session.id;
    const parsed=method==='POST'?await parseRequest(req):null;
    if (parsed?.error) return fail(parsed.status,parsed.error);
    const snapshot=await authorizedSnapshot(storage,actor,{request:parsed?.value,thread:letter?.thread});
    if (!snapshot) return fail(403,'mail_not_granted');
    if (method==='GET') {
      const args={session,roster:snapshot.roster,mailGrants:snapshot.mailAllowedIds,state:snapshot.state};
      const out=letter?await readMyMailLetter({
        ...args,...letter,readPrivateLetter:()=>storage.readMailLetter(snapshot.head,letter.id)
      }):readMyMailIndex(args);
      return response(out.status,out.body);
    }
    const request=parsed.value;
    if (!participantsAllowed(snapshot,actor,request)) return fail(403,'mail_not_granted');
    const allowed=await consumeQuota({actor,operation:request.op});
    if (allowed===false) return fail(429,'rate_limited');
    if (allowed!==true) return fail(503,'unavailable');
    let cached=snapshot, revoked=false;
    const out=await executeOrbitWrite({session,body:{scope:'Mail',request},storage:{
      async snapshot() {
        const s=cached || await authorizedSnapshot(storage,actor,{request});
        cached=null;
        if(!s || !participantsAllowed(s,actor,request)) {revoked=true; throw new Error('Mail authorization changed');}
        return s;
      },
      compareAndWrite:(_,head,files)=>storage.compareAndWrite('Mail',head,files)
    }});
    return revoked?fail(403,'mail_not_granted'):response(out.status,out.body);
  } catch { return fail(503,'unavailable'); }
}
