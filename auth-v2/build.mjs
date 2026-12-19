import {copyFile, mkdir, readdir} from 'node:fs/promises';
const expected = new Set(['index.html', 'login.css', 'login.mjs', '_worker.js']);
const dist = new URL('./dist/', import.meta.url);
await mkdir(dist, {recursive:true});
for (const name of await readdir(dist)) {
  if (!expected.has(name)) throw new Error('Unexpected public artifact: '+name);
}
for (const name of expected) {
  const relative = name==='_worker.js' ? './worker.mjs' : './public/'+name;
  await copyFile(new URL(relative,import.meta.url), new URL(name,dist));
}
console.log('Cloudflare Pages bundle: '+[...expected].join(', '));
