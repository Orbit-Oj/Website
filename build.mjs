import {readFileSync as read, writeFileSync as write} from 'node:fs'
import {createHash} from 'node:crypto'
const load=path=>read(new URL(path,import.meta.url),'utf8')
const modules=['lib/core.mjs','lib/mail.mjs','lib/github.mjs','lib/catalog.mjs','lib/credentials.mjs','app/ide.mjs','app/ui.mjs','app/statements.mjs','app/packs.mjs','app/remote.mjs','app/portal.mjs']
const math='/* '+load('vendor/KaTeX-LICENSE.txt')+' */\nconst orbitMath=(()=>{const module={exports:{}},exports=module.exports;\n'+load('vendor/katex.min.js')+'\nreturn module.exports})()\n'
const markdown='/* '+load('vendor/markdown-it-LICENSE.txt')+' */\nconst orbitMarkdown=(()=>{const module={exports:{}},exports=module.exports;\n'+load('vendor/markdown-it.min.js')+'\nreturn module.exports})()\n'
const program='(()=>{\n"use strict";\n'+math+markdown+'const seeds='+load('app/seeds.json')+';\n'+modules.map(m=>
  load(m).replace(/^import .*$/gm,'').replace(/^export /gm,'')).join('\n')+'\n})();'
new Function(program)
const sha=createHash('sha256').update(program).digest('base64')
const page=load('app/page.html').replace('SCRIPT_DIGEST',sha).replace('/* STYLE */',()=>load('app/style.css')+'\n'+load('app/portal.css')).replace('/* APP */',()=>program)
write(new URL('index.html',import.meta.url),page)
console.log('index.html',page.length,'characters')

