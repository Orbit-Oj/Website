import {readFileSync as read, writeFileSync as write} from 'node:fs'
import {createHash} from 'node:crypto'
import {dirname,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {mkdirSync} from 'node:fs'
const load=path=>read(new URL(path,import.meta.url),'utf8')
const mainOutput=fileURLToPath(new URL('index.html',import.meta.url))
const args=process.argv.slice(2)
if(args.length&&(args.length!==2||args[0]!=='--auth-v2-read'||!args[1].endsWith('.html')))throw Error('Usage: node build.mjs [--auth-v2-read /temporary/output.html]')
const orbitReadPreview=args.length===2,output=orbitReadPreview?resolve(args[1]):mainOutput
if(orbitReadPreview&&output===mainOutput)throw Error('OAuth read preview must not overwrite the legacy index.html')
const modules=['lib/core.mjs','lib/mail.mjs','lib/github.mjs','lib/catalog.mjs','lib/credentials.mjs','lib/orbit-v2.mjs','app/ide.mjs','app/ui.mjs','app/statements.mjs','app/packs.mjs','app/remote.mjs','app/admin.mjs','app/portal.mjs']
const math='/* '+load('vendor/KaTeX-LICENSE.txt')+' */\nconst orbitMath=(()=>{const module={exports:{}},exports=module.exports;\n'+load('vendor/katex.min.js')+'\nreturn module.exports})()\n'
const markdown='/* '+load('vendor/markdown-it-LICENSE.txt')+' */\nconst orbitMarkdown=(()=>{const module={exports:{}},exports=module.exports;\n'+load('vendor/markdown-it.min.js')+'\nreturn module.exports})()\n'
const fastIndexSha=orbitReadPreview&&/^[a-f0-9]{64}$/.test(process.env.ORBIT_FAST_INDEX_SHA256||'')?process.env.ORBIT_FAST_INDEX_SHA256:''
const program='(()=>{\n"use strict";\n'+math+markdown+'const orbitReadPreview='+JSON.stringify(orbitReadPreview)+';\nconst fastPublicIndexSha='+JSON.stringify(fastIndexSha)+';\nconst seeds='+load('app/seeds.json')+';\n'+modules.map(m=>
  load(m).replace(/^import .*$/gm,'').replace(/^export /gm,'')).join('\n')+'\n})();'
new Function(program)
const sha=createHash('sha256').update(program).digest('base64')
const page=load('app/page.html').replace('SCRIPT_DIGEST',sha).replace('/* STYLE */',()=>load('app/style.css')+'\n'+load('app/portal.css')).replace('/* APP */',()=>program)
if(orbitReadPreview)mkdirSync(dirname(output),{recursive:true})
write(output,page)
console.log(orbitReadPreview?'OAuth read preview':'index.html',page.length,'characters')

