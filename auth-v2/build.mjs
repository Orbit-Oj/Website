import {copyFile, mkdir, readdir, readFile, writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const flags=process.argv.slice(2);
if(flags.length&&!(flags.length===1&&flags[0]==='--with-read-preview')) throw Error('Usage: node auth-v2/build.mjs [--with-read-preview]');
const includePreview=flags.includes('--with-read-preview');
const expected = new Set(['index.html', 'login.css', 'login.mjs', '_worker.js']);
if(includePreview)expected.add('preview.html');
const dist = new URL('./dist/', import.meta.url);
await mkdir(dist, {recursive:true});
for (const name of await readdir(dist)) {
  if (!expected.has(name)) throw new Error('Unexpected public artifact: '+name);
}
for (const name of expected) {
  if (name==='_worker.js') {
    // Pages direct upload expects one advanced-mode worker file; no gateway source as a static asset.
    const [main,gateway]=await Promise.all(['./worker.mjs','./gateway.mjs'].map(file=>readFile(new URL(file,import.meta.url),'utf8')));
    const gatewayImport="import {gatewayEnabled, gatewayRoute, canonicalMember, serveGateway} from './gateway.mjs';\n";
    if (!main.startsWith(gatewayImport)) throw Error('Unexpected gateway import');
    const source=gateway.replace(/^export (?=(?:async )?(?:function|const) )/gm,'');
    await writeFile(new URL(name,dist),source+'\n'+main.slice(gatewayImport.length));
  } else if(name==='preview.html') {
    execFileSync(process.execPath,[fileURLToPath(new URL('../build.mjs',import.meta.url)),'--auth-v2-read',fileURLToPath(new URL(name,dist))],{stdio:'inherit'});
  } else await copyFile(new URL('./public/'+name,import.meta.url),new URL(name,dist));
}
console.log('Cloudflare Pages bundle: '+[...expected].join(', '));
