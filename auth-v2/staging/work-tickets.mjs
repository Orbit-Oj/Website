import {memberPermissionsEnabled} from './member-permissions.mjs';

export const WORK_TICKETS_ROUTE='/api/oj/tickets';
export const PUBLIC_WORK_TICKETS_ROUTE='/api/oj/public-tickets';
export const TICKET_PUBLICATION_ROUTE='/api/oj/ticket-publication';
export const workTicketsEnabled=env=>env?.ORBIT_WORK_TICKETS==='enabled'&&memberPermissionsEnabled(env)&&env.ORBIT_PREVIEW_ASSET==='enabled';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const isId=x=>typeof x==='string'&&uuid.test(x);
const statuses=['open','processing','resolved'],categories=['bug','question','suggestion','other'];
const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'};
const send=(status,body,extra={})=>Response.json(body,{status,headers:{...headers,...extra}});
const fail=(status,error,extra)=>send(status,{error},extra);
const validText=(s,n)=>typeof s==='string'&&s.trim().length>0&&!/[\uD800-\uDFFF\u0000]/u.test(s)&&new TextEncoder().encode(s).length<=n;
const exact=(x,keys)=>x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const elevated=role=>role==='owner'||role==='admin';
const ticketRow=r=>({id:r.id,author:String(r.author),login:r.login,title:r.title,category:r.category,status:r.status,revision:r.revision,createdAt:r.created_at,updatedAt:r.updated_at});
const eventRow=r=>({id:r.id,by:String(r.actor),login:r.login,kind:r.kind,text:r.body,status:r.status,at:r.at});
async function parse(req){
  if(!/^application\/json(?:\s*;\s*charset\s*=\s*utf-8)?$/i.test(req.headers.get('Content-Type')??'')||!req.body)return null;
  const reader=req.body.getReader(),buf=new Uint8Array(28000);let n=0;
  try{
    while(true){const {done,value}=await reader.read();if(done)break;
      if(n+value.length>buf.length){void reader.cancel().catch(()=>{});return null}
      buf.set(value,n);n+=value.length;
    }
    const v=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(buf.subarray(0,n)));
    if(!isId(v?.id))return null;
    if(v.op==='create'&&exact(v,['id','op','title','category','text'])&&validText(v.title,360)&&Array.from(v.title).length<=120&&categories.includes(v.category)&&validText(v.text,4096))
      return {id:v.id,ticket:v.id,kind:'create',title:v.title.trim(),category:v.category,body:v.text.trim(),status:null,expected:0};
    if(!isId(v.ticket)||!Number.isSafeInteger(v.revision)||v.revision<1||v.revision>=200)return null;
    if(v.op==='reply'&&exact(v,['id','op','ticket','revision','text'])&&validText(v.text,4096))
      return {id:v.id,ticket:v.ticket,kind:'reply',title:null,category:null,body:v.text.trim(),status:null,expected:v.revision};
    if(v.op==='status'&&exact(v,['id','op','ticket','revision','status'])&&statuses.includes(v.status))
      return {id:v.id,ticket:v.ticket,kind:'status',title:null,category:null,body:null,status:v.status,expected:v.revision};
    return null;
  }catch{return null}finally{reader.releaseLock()}
}

// This route never reads the private ticket, identity, or timeline tables.
export async function servePublicWorkTickets(req,{enabled,db,origin}={}){
  if(!enabled||!db)return fail(404,'not_found');
  if(req.method!=='GET')return fail(405,'method',{Allow:'GET'});
  const u=new URL(req.url),from=req.headers.get('Origin'),site=req.headers.get('Sec-Fetch-Site');
  if(u.protocol!=='https:'||u.origin!==origin||(from!==null&&from!==origin)||
    (site!==null&&!['same-origin','none'].includes(site)))return fail(403,'origin');
  const offset=u.searchParams.get('offset');
  if([...u.searchParams.keys()].some(k=>k!=='offset')||u.searchParams.getAll('offset').length>1||
    (offset!==null&&(!/^\d{1,6}$/.test(offset)||Number(offset)>100000)))return fail(400,'bad_request');
  const start=Number(offset??0);
  try{
    const {results}=await db.prepare('SELECT public_id AS id,title,summary,status FROM orbit_v2_ticket_publications WHERE public_id IS NOT NULL ORDER BY changed_at DESC,public_id DESC LIMIT 51 OFFSET ?').bind(start).all();
    return send(200,{items:results.slice(0,50).map(({id,title,summary,status})=>({id,title,summary,status})),nextOffset:results.length>50?start+50:null});
  }catch{return fail(503,'unavailable')}
}
async function parsePublication(req){
  if(!/^application\/json(?:\s*;\s*charset\s*=\s*utf-8)?$/i.test(req.headers.get('Content-Type')??'')||!req.body)return null;
  const reader=req.body.getReader(),buf=new Uint8Array(18000);let n=0;
  try{
    while(true){
      const {done,value}=await reader.read();if(done)break;
      if(n+value.length>buf.length){void reader.cancel().catch(()=>{});return null}
      buf.set(value,n);n+=value.length;
    }
    const v=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(buf.subarray(0,n)));
    if(!isId(v?.ticket)||!Number.isSafeInteger(v.revision)||v.revision<0||v.revision>=1000000)return null;
    if(v.op==='withdraw'&&exact(v,['ticket','revision','op'])&&v.revision>0)return v;
    if(v.op==='publish'&&exact(v,['ticket','revision','op','title','summary','status'])&&
       validText(v.title,360)&&Array.from(v.title).length<=120&&validText(v.summary,3072)&&statuses.includes(v.status))
      return {...v,title:v.title.trim(),summary:v.summary.trim()};
    return null;
  }catch{return null}finally{reader.releaseLock()}
}
const publicationRow=r=>r?{revision:r.revision,publicId:r.public_id,title:r.title,summary:r.summary,status:r.status}:
  {revision:0,publicId:null,title:null,summary:null,status:null};

// A fresh canonical roster and the live D1 session/policy must both authorize.
// All data queries (including the actual insert) use the latter as an SQL gate.
export async function serveWorkTickets(req,{enabled,db,origin,session,readRoster}={}){
  const u=new URL(req.url),method=req.method;
  const publication=u.pathname===TICKET_PUBLICATION_ROUTE;
  if(!enabled||!db||typeof readRoster!=='function'||(!publication&&u.pathname!==WORK_TICKETS_ROUTE))return fail(404,'not_found');
  if(!['GET','POST'].includes(method))return fail(405,'method',{Allow:'GET, POST'});
  const header=req.headers.get('Origin'),site=req.headers.get('Sec-Fetch-Site');
  if(u.protocol!=='https:'||u.origin!==origin||((header!==null||method==='POST')&&header!==origin)||
      (site!==null&&site!=='same-origin'&&!(method==='GET'&&site==='none')))return fail(403,'origin');
  const ticket=u.searchParams.get('ticket'),offset=u.searchParams.get('offset');
  if((method==='POST'&&u.search)||(publication&&method==='GET'&&(!ticket||offset!==null))||[...u.searchParams.keys()].some(k=>!['ticket','offset'].includes(k))||
    u.searchParams.getAll('ticket').length>1||u.searchParams.getAll('offset').length>1||
    (ticket!==null&&(!isId(ticket)||offset!==null))||(offset!==null&&(!/^\d{1,6}$/.test(offset)||Number(offset)>100000)))return fail(400,'bad_request');
  const id=Number(session?.github_id),hash=session?.session_hash;
  if(!Number.isSafeInteger(id)||id<1||typeof hash!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(hash))return fail(401,'signed_out');
  try{
    const roster=await readRoster(),actor=roster?.members?.find(m=>m.id===String(id));
    if(!actor||!['member','admin','owner'].includes(actor.role)||!/^[-\w]{1,39}$/.test(actor.login))return fail(403,'member_required');
    const auth=`WITH actor AS (
      SELECT m.github_id,
        CASE WHEN ?=1 AND (m.role IN ('admin','owner') OR p.special_admin=1) THEN 1 ELSE 0 END AS admin,
        COALESCE(p.post_tickets,1) AS can_post
      FROM orbit_v2_sessions s JOIN orbit_v2_members m ON m.github_id=s.github_id
      LEFT JOIN orbit_v2_member_permissions p ON p.github_id=m.github_id
      WHERE s.github_id=? AND s.session_hash=? AND s.expires>unixepoch() AND m.active=1
        AND (m.role IN ('admin','owner') OR EXISTS(SELECT 1 FROM orbit_v2_enrollment e WHERE e.github_id=m.github_id AND e.state='approved'))
        AND COALESCE(p.basic_access,1)=1
      ) `;
    const q=(sql,...args)=>db.prepare(auth+sql).bind(+elevated(actor.role),id,hash,...args);
    const who=()=>q('SELECT admin,can_post FROM actor').first();
    const scope='EXISTS(SELECT 1 FROM actor a WHERE a.admin=1 OR a.github_id=t.author)';
    const live=await who();
    if(!live)return fail(401,'signed_out');
    if(publication){
      if(!live.admin)return fail(403,'ticket_not_granted');
      const v=method==='POST'?await parsePublication(req):null;
      if(method==='POST'&&!v)return fail(400,'bad_request');
      const privateId=ticket??v.ticket;
      const getPublication=()=>q(`SELECT t.id,p.public_id,p.title,p.summary,p.status,COALESCE(p.revision,0) AS revision
        FROM orbit_v2_tickets t LEFT JOIN orbit_v2_ticket_publications p ON p.private_id=t.id
        WHERE t.id=? AND EXISTS(SELECT 1 FROM actor WHERE admin=1)`,privateId).first();
      const prior=await getPublication();
      if(!prior)return fail(404,'not_found');
      if(method==='GET')return send(200,{publication:publicationRow(prior)});
      if(prior.revision!==v.revision)return fail(409,'state_changed');
      if(v.op==='withdraw'&&!prior.public_id)return fail(409,'state_changed');
      const row=v.op==='withdraw'?await q(`UPDATE orbit_v2_ticket_publications
        SET public_id=NULL,title=NULL,summary=NULL,status=NULL,revision=revision+1,changed_at=unixepoch()
        WHERE private_id=? AND revision=? AND public_id IS NOT NULL AND EXISTS(SELECT 1 FROM actor WHERE admin=1)
        RETURNING revision,public_id,title,summary,status`,privateId,v.revision).first():
        v.revision===0?await q(`INSERT INTO orbit_v2_ticket_publications(private_id,public_id,title,summary,status,revision,changed_at)
        SELECT t.id,?,?,?,?,1,unixepoch() FROM orbit_v2_tickets t WHERE t.id=? AND EXISTS(SELECT 1 FROM actor WHERE admin=1)
        ON CONFLICT(private_id) DO NOTHING RETURNING revision,public_id,title,summary,status`,
        crypto.randomUUID(),v.title,v.summary,v.status,privateId).first():
        await q(`UPDATE orbit_v2_ticket_publications SET public_id=COALESCE(public_id,?),title=?,summary=?,status=?,revision=revision+1,changed_at=unixepoch()
        WHERE private_id=? AND revision=? AND EXISTS(SELECT 1 FROM actor WHERE admin=1)
        RETURNING revision,public_id,title,summary,status`,crypto.randomUUID(),v.title,v.summary,v.status,privateId,v.revision).first();
      if(row)return send(200,{publication:publicationRow(row)});
      const current=await who();
      if(!current)return fail(401,'signed_out');
      if(!current.admin)return fail(403,'ticket_not_granted');
      return fail(409,'state_changed');
    }
    if(method==='GET'){
      if(ticket){
        const [t,events,authResult]=await db.batch([
          q('SELECT t.* FROM orbit_v2_tickets t WHERE t.id=? AND '+scope,ticket),
          q('SELECT e.* FROM orbit_v2_ticket_events e JOIN orbit_v2_tickets t ON t.id=e.ticket WHERE t.id=? AND '+scope+' ORDER BY e.seq LIMIT 200',ticket),
          q('SELECT admin,can_post FROM actor')
        ]);
        const current=authResult.results[0],row=t.results[0];
        if(!current)return fail(401,'signed_out');
        if(!row)return fail(404,'not_found');
        return send(200,{ticket:ticketRow(row),events:events.results.map(eventRow),canManage:current.admin===1,canPost:current.can_post===1});
      }
      const start=Number(offset??0);
      const [items,authResult]=await db.batch([
        q('SELECT t.* FROM orbit_v2_tickets t WHERE '+scope+' ORDER BY t.updated_at DESC,t.id DESC LIMIT 51 OFFSET ?',start),
        q('SELECT admin,can_post FROM actor')
      ]);
      const current=authResult.results[0];
      if(!current)return fail(401,'signed_out');
      return send(200,{items:items.results.slice(0,50).map(ticketRow),nextOffset:items.results.length>50?start+50:null,canManage:current.admin===1,canPost:current.can_post===1});
    }
    const v=await parse(req);
    if(!v)return fail(400,'bad_request');
    if(v.kind==='create'&&!live.can_post||v.kind==='status'&&!live.admin||v.kind==='reply'&&!live.admin&&!live.can_post)return fail(403,'ticket_not_granted');
    const existing=()=>q('SELECT e.* FROM orbit_v2_ticket_events e JOIN orbit_v2_tickets t ON t.id=e.ticket WHERE e.id=? AND e.actor=? AND '+scope,v.id,id).first();
    const matches=e=>e.ticket===v.ticket&&e.kind===v.kind&&e.title===v.title&&e.category===v.category&&e.body===v.body&&e.status===v.status&&e.expected===v.expected;
    const old=await existing();
    if(old)return matches(old)?send(200,{id:v.id,ticket:v.ticket}):fail(409,'request_conflict');
    const updated=await q(`INSERT INTO orbit_v2_ticket_events(id,ticket,actor,login,kind,title,category,body,status,expected,at)
      SELECT ?,?,a.github_id,?,?,?,?,?,?,?,unixepoch() FROM actor a
      WHERE (SELECT count(*) FROM orbit_v2_ticket_events e WHERE e.actor=a.github_id AND e.at>unixepoch()-60)<10
        AND (SELECT count(*) FROM orbit_v2_ticket_events e WHERE e.actor=a.github_id AND e.at>unixepoch()-86400)<100
        AND ((?='create' AND a.can_post=1 AND
          (SELECT count(*) FROM orbit_v2_ticket_events e WHERE e.actor=a.github_id AND e.kind='create' AND e.at>unixepoch()-86400)<20)
          OR (?<>'create' AND EXISTS(SELECT 1 FROM orbit_v2_tickets t
            WHERE t.id=? AND t.revision=? AND t.revision<200
            AND ((?='status' AND a.admin=1 AND t.status<>?)
              OR (?='reply' AND t.status<>'resolved' AND (a.admin=1 OR (a.can_post=1 AND t.author=a.github_id)))))))
      ON CONFLICT(id) DO NOTHING RETURNING id`,
      v.id,v.ticket,actor.login,v.kind,v.title,v.category,v.body,v.status,v.expected,
      v.kind,v.kind,v.ticket,v.expected,v.kind,v.status,v.kind).first();
    if(updated)return send(200,{id:v.id,ticket:v.ticket});
    const current=await who();
    if(!current)return fail(401,'signed_out');
    const retry=await existing();
    if(retry)return matches(retry)?send(200,{id:v.id,ticket:v.ticket}):fail(409,'request_conflict');
    if(v.kind==='create'&&!current.can_post||v.kind==='status'&&!current.admin||v.kind==='reply'&&!current.admin&&!current.can_post)return fail(403,'ticket_not_granted');
    if(v.kind!=='create'){
      const t=await q('SELECT t.revision,t.status FROM orbit_v2_tickets t WHERE t.id=? AND '+scope,v.ticket).first();
      if(!t)return fail(404,'not_found');
      if(t.revision!==v.expected||t.revision>=200||v.kind==='reply'&&t.status==='resolved'||v.kind==='status'&&t.status===v.status)return fail(409,'state_changed');
    }
    const rate=await q(`SELECT count(*) AS day_count, sum(at>unixepoch()-60) AS minute_count,
      sum(kind='create') AS new_count FROM orbit_v2_ticket_events WHERE actor IN (SELECT github_id FROM actor) AND at>unixepoch()-86400`).first();
    if(rate.day_count>=100||rate.minute_count>=10||v.kind==='create'&&rate.new_count>=20)return fail(429,'rate_limit');
    return fail(409,'state_changed');
  }catch{return fail(503,'unavailable')}
}
