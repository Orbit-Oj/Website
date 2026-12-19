import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {Miniflare} from 'miniflare';
import {b64,request,rsa} from '../../lib/core.mjs';
import {seal,openLetter} from '../../lib/mail.mjs';

test('single OAuth Worker, actual D1 isolation: archive, moderator review and encrypted mail',async t=>{
  const origin='https://auth.example';
  const roster={members:[{id:'42',login:'fixture-member',role:'member'},{id:'43',login:'fixture-owner',role:'owner'},{id:'44',login:'fixture-ungranted',role:'member'}]};
  const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
  const mf=new Miniflare({modules:true,modulesRoot:fileURLToPath(new URL('../..',import.meta.url)),
    scriptPath:fileURLToPath(new URL('../worker.mjs',import.meta.url)),compatibilityDate:'2025-11-01',d1Databases:['DB'],
    bindings:{APP_ORIGIN:origin,ORBIT_GATEWAY:'read-only-v1',ORBIT_PREVIEW_ASSET:'enabled',ORBIT_SUBMISSIONS_WRITE:'enabled',ORBIT_MAIL_PREVIEW:'enabled',
      ORBIT_PREVIEW_STORAGE:'d1',ORBIT_PREVIEW_MAIL_IDS:'42,43',ORBIT_READ_APP_CLIENT_ID:'FixtureClientID',ORBIT_READ_INSTALLATION_ID:'4321',
      ORBIT_READ_APP_PKCS8_B64:privateKey.export({format:'der',type:'pkcs8'}).toString('base64')},
    outboundService:async req=>{
      const u=new URL(req.url);
      if(u.pathname==='/app/installations/4321/access_tokens')return Response.json({token:'fixture-install-token',
        expires_at:new Date(Date.now()+3600e3).toISOString(),permissions:{contents:'read',metadata:'read'},repository_selection:'selected',
        repositories:['Users','Database','Submissions'].map(r=>({full_name:'Orbit-Oj/'+r,private:true}))});
      assert.equal(req.method,'GET');assert.equal(u.href,'https://api.github.com/repos/Orbit-Oj/Users/contents/members.json?ref=main');
      return Response.json(roster);
    }});
  t.after(()=>mf.dispose());
  const db=await mf.getD1Database('DB');
  for(const file of ['0001_auth.sql','0002_submissions_limits.sql','0003_isolated_preview.sql']){
    const raw=await readFile(new URL('../migrations/'+file,import.meta.url),'utf8');
    for(const stmt of raw.replace(/^--.*$/gm,'').trim().split(/;\s*(?=CREATE\b|INSERT\b|$)/i).filter(Boolean))await db.prepare(stmt).run();
  }
  const cookie=i=>'__Host-orbit_v2_session='+String(i).repeat(64);
  for(const [i,m] of roster.members.entries()){
    await db.prepare('INSERT INTO orbit_v2_members VALUES (?,?,1)').bind(+m.id,m.role).run();
    await db.prepare('INSERT INTO orbit_v2_sessions VALUES (?,?,?,?)').bind(createHash('sha256').update(String(i+1).repeat(64)).digest('base64url'),+m.id,m.login,Math.floor(Date.now()/1000)+3600).run();
  }
  async function call(path,i,body){
    const headers={Cookie:cookie(i)};
    if(body){headers.Origin=origin;headers['Content-Type']='application/json';}
    const r=await mf.dispatchFetch(origin+path,{method:body?'POST':'GET',headers,body:body?JSON.stringify(body):undefined});
    return {status:r.status,...await r.json()};
  }
  const sub='/api/oj/submissions', mail='/api/oj/mail';
  const caps=await call('/api/me',1);
  assert.equal(caps.submissionsWrite,true);assert.equal(caps.mailPreview,true);
  assert.equal((await call('/api/me',3)).mailPreview,undefined);
  assert.equal((await call(mail,3)).status,403);
  const rec=request('record',{task:'P1001',language:'C++17',code:'int main(){return 0;}'});
  assert.equal((await call(sub,1,rec)).status,200);
  assert.equal((await call(sub,1,rec)).status,200);
  assert.equal(Object.keys((await call('/api/oj/records',1)).records).length,1);
  const bind=request('bind',{oj:'cf',handle:'fixture_handle'});
  assert.equal((await call(sub,1,bind)).status,200);
  const approve=request('review',{ticket:bind.id,accept:true});
  assert.equal((await call(sub,1,approve)).status,403);
  assert.equal((await call(sub,2,approve)).status,200);
  assert.equal((await call('/api/oj/profile',1)).me.links.cf,'fixture_handle');
  const pair=()=>crypto.subtle.generateKey({...rsa,modulusLength:2048,publicExponent:new Uint8Array([1,0,1])},true,['encrypt','decrypt']);
  const [a,b]=await Promise.all([pair(),pair()]);
  const key=x=>crypto.subtle.exportKey('spki',x.publicKey).then(b64);
  const [ka,kb]=await Promise.all([key(a),key(b)]);
  assert.equal((await call(mail,1,request('key',{pub:ka}))).status,200);
  assert.equal((await call(mail,2,request('key',{pub:kb}))).status,200);
  const msg=await seal({42:ka,43:kb},'42',['43'],'preview-only text','d-42-43');
  assert.equal((await call(mail,1,msg)).status,200);
  assert.equal((await call(mail,1,msg)).status,200);
  const got=await call(mail+'/letters/d-42-43/'+msg.id,2);
  assert.equal(got.status,200);assert.deepEqual(Object.keys(got.wrapped),['43']);
  const thread=(await call(mail,2)).threads['d-42-43'];
  assert.equal((await openLetter(b.privateKey,'43','d-42-43',thread.ids,thread.messages[0],got)).text,'preview-only text');
  const raw=await db.prepare("SELECT files FROM orbit_v2_preview_data WHERE scope='Mail'").first();
  assert.ok(!raw.files.includes('preview-only text'));
  assert.equal((await call(mail+'/letters/d-42-43/'+msg.id,3)).status,403);
});
