import {copyFile, mkdir, readdir,readFile,unlink,writeFile} from 'node:fs/promises';
import {build} from 'esbuild';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {buildFastPublicBank} from './public-index.mjs';
import {helperPackageName,buildHelperPackage} from './helper-package.mjs';
import {statementRuntime,statementRuntimeName} from '../tools/statement-runtime.mjs';
const flags=process.argv.slice(2);
if(flags.length&&!(flags.length===1&&flags[0]==='--with-read-preview')) throw Error('Usage: node auth-v2/build.mjs [--with-read-preview]');
const includePreview=flags.includes('--with-read-preview');
const expected = new Set(['index.html', 'login.css', 'login.mjs', 'network-mode.mjs', '_worker.js', 'helper-edge-privacy.html']);
if(includePreview){expected.add(helperPackageName);expected.add('preview.html');expected.add('public-index.bin');expected.add('app-cache-sw.js');expected.add(statementRuntimeName);}
const dist = new URL('./dist/', import.meta.url);
await mkdir(dist, {recursive:true});
for (const name of await readdir(dist)) {
  if (!expected.has(name)) {
    if(includePreview&&/^statement-renderer-[a-f0-9]{64}\.js$/.test(name))await unlink(new URL(name,dist));
    else throw new Error('Unexpected public artifact: '+name);
  }
}
const fastIndex=includePreview?await buildFastPublicBank(new URL('public-index.bin',dist)):{digest:'',starter:'[]'};
for (const name of expected) {
  if (name==='_worker.js') {
    // Bundle only the Worker dependency graph; never include env or secrets.
    await build({entryPoints:[fileURLToPath(new URL('./worker.mjs',import.meta.url))],
      outfile:fileURLToPath(new URL(name,dist)),bundle:true,format:'esm',
      platform:'browser',target:'es2022',legalComments:'inline',logLevel:'warning'});
  } else if(name==='preview.html') {
    const artifactNames=['_worker.js','index.html','login.css','login.mjs','network-mode.mjs','helper-edge-privacy.html',helperPackageName,'public-index.bin'];
    const deployHash=createHash('sha256');
    for(const asset of artifactNames){
      const digest=createHash('sha256').update(await readFile(new URL(asset,dist))).digest('hex');
      deployHash.update(asset+':'+digest+'\n');
    }
    deployHash.update(await readFile(new URL('./public/app-cache-sw.js',import.meta.url)));
    execFileSync(process.execPath,[fileURLToPath(new URL('../build.mjs',import.meta.url)),'--auth-v2-read',fileURLToPath(new URL(name,dist))],{stdio:'inherit',env:{...process.env,ORBIT_FAST_INDEX_SHA256:fastIndex.digest,ORBIT_FAST_INDEX_STARTER:fastIndex.starter,ORBIT_SPLIT_RENDERER:'1',ORBIT_DEPLOYMENT_SHA256:deployHash.digest('hex')}});
  } else if(name==='app-cache-sw.js'){
    const digest=createHash('sha256').update(await readFile(new URL('preview.html',dist))).digest('hex');
    const template=await readFile(new URL('./public/app-cache-sw.js',import.meta.url),'utf8');
    await writeFile(new URL(name,dist),template.replace('ORBIT_STATIC_SHELL_SHA256',digest));
  } else if(name==='network-mode.mjs'){
    await copyFile(new URL('../app/network-mode.mjs',import.meta.url),new URL(name,dist));
  } else if(name==='login.css'){
    const css=await readFile(new URL('./public/login.css',import.meta.url),'utf8');
    const network=await readFile(new URL('../app/network-mode.css',import.meta.url),'utf8');
    await writeFile(new URL(name,dist),css+'\n'+network);
  } else if(name===helperPackageName)await buildHelperPackage(new URL(name,dist));
  else if(name===statementRuntimeName)await writeFile(new URL(name,dist),statementRuntime);
  else if(name!=='public-index.bin')await copyFile(new URL('./public/'+name,import.meta.url),new URL(name,dist));
}
console.log('Cloudflare Pages bundle: '+[...expected].join(', '));
