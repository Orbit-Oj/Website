import {test} from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.mjs';
import {publicGithubAvatar} from '../staging/network-assets.mjs';
const origin='https://orbit-oj-auth-lab.pages.dev';
const env={APP_ORIGIN:origin,ORBIT_GATEWAY:'read-only-v1',ORBIT_PREVIEW_ASSET:'enabled',ORBIT_PREVIEW_STORAGE:'d1-durable'};
test('first-visit hint uses Cloudflare country only, sends no country/IP, excludes a browser with a session cookie',async()=>{
  const fixture=async(country,cookie,spoof)=>{
    const req=new Request(origin+'/api/network-hint',{headers:{...(cookie?{Cookie:cookie}:{}),...(spoof?{'CF-IPCountry':'CN'}:{})}});
    Object.defineProperty(req,'cf',{value:country?{country}:undefined});
    return worker.fetch(req,env);
  };
  const cn=await fixture('CN');assert.equal(cn.headers.get('Cache-Control'),'no-store');assert.deepEqual(await cn.json(),{offer:true});
  assert.deepEqual(await (await fixture(undefined,undefined,true)).json(),{offer:false});
  assert.deepEqual(await (await fixture('TW')).json(),{offer:false});
  assert.deepEqual(await (await fixture('CN','__Host-orbit_v2_session='+('a'.repeat(64)))).json(),{offer:false});
  assert.equal((await worker.fetch(new Request(origin+'/api/network-hint',{method:'POST'}),env)).status,405);
});
test('avatar HTTPS host and size fixed; caller secrets, redirects and non-images excluded',async()=>{
  const req=new Request(origin+'/public-github-avatar/1234',{headers:{Cookie:'secret=x',Authorization:'Bearer secret','x-forwarded-for':'external'}}),url=new URL(req.url);
  const good=await publicGithubAvatar(req,url,{},async (target,options)=>{
    assert.equal(target,'https://avatars.githubusercontent.com/u/1234?s=80');
    assert.equal(options.credentials,'omit');assert.equal(options.redirect,'error');assert.deepEqual(Object.keys(options.headers),['Accept']);
    return new Response(new Uint8Array([1,2,3]),{headers:{'Content-Type':'image/png','Set-Cookie':'foo=x'}});
  });
  assert.equal(good.status,200);assert.equal(good.headers.get('Set-Cookie'),null);
  for (const remote of [new Response('<svg/onload=1>',{headers:{'Content-Type':'image/svg+xml'}}),new Response(new Uint8Array(192*1024+5),{headers:{'Content-Type':'image/png'}}),Response.redirect('https://example.com')]){
    assert.equal((await publicGithubAvatar(req,url,{},async()=>remote)).status,404);
  }
  assert.equal((await publicGithubAvatar(req,new URL(url+'?from=example.com'),{},async()=>assert.fail('never fetch'))).status,404);
});
