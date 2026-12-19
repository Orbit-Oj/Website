import {copyFile, mkdir, readdir,readFile,writeFile} from 'node:fs/promises';
import {build} from 'esbuild';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {buildFastPublicBank} from './public-index.mjs';
const flags=process.argv.slice(2);
if(flags.length&&!(flags.length===1&&flags[0]==='--with-read-preview')) throw Error('Usage: node auth-v2/build.mjs [--with-read-preview]');
const includePreview=flags.includes('--with-read-preview');
const expected = new Set(['index.html', 'login.css', 'login.mjs', '_worker.js']);
if(includePreview){expected.add('preview.html');expected.add('public-index.bin');expected.add('app-cache-sw.js');}
const dist = new URL('./dist/', import.meta.url);
await mkdir(dist, {recursive:true});
for (const name of await readdir(dist)) {
  if (!expected.has(name)) throw new Error('Unexpected public artifact: '+name);
}
const fastIndexSha=includePreview?await buildFastPublicBank(new URL('public-index.bin',dist)):'';
for (const name of expected) {
  if (name==='_worker.js') {
    // Bundle only the Worker dependency graph; never include env or secrets.
    await build({entryPoints:[fileURLToPath(new URL('./worker.mjs',import.meta.url))],
      outfile:fileURLToPath(new URL(name,dist)),bundle:true,format:'esm',
      platform:'browser',target:'es2022',legalComments:'inline',logLevel:'warning'});
  } else if(name==='preview.html') {
    execFileSync(process.execPath,[fileURLToPath(new URL('../build.mjs',import.meta.url)),'--auth-v2-read',fileURLToPath(new URL(name,dist))],{stdio:'inherit',env:{...process.env,ORBIT_FAST_INDEX_SHA256:fastIndexSha}});
  } else if(name==='app-cache-sw.js'){
    const digest=createHash('sha256').update(await readFile(new URL('preview.html',dist))).digest('hex');
    const template=await readFile(new URL('./public/app-cache-sw.js',import.meta.url),'utf8');
    await writeFile(new URL(name,dist),template.replace('ORBIT_STATIC_SHELL_SHA256',digest));
  } else if(name!=='public-index.bin')await copyFile(new URL('./public/'+name,import.meta.url),new URL(name,dist));
}
console.log('Cloudflare Pages bundle: '+[...expected].join(', '));
