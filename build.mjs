import {readFileSync as read, writeFileSync as write} from 'node:fs'
import {createHash} from 'node:crypto'
const load=path=>read(new URL(path,import.meta.url),'utf8')
const modules=['lib/core.mjs','lib/mail.mjs','lib/github.mjs','lib/catalog.mjs','app/ide.mjs','app/ui.mjs','app/packs.mjs','app/portal.mjs']
const program='(()=>{\n"use strict";\nconst seeds='+load('app/seeds.json')+';\n'+modules.map(m=>
  load(m).replace(/^import .*$/gm,'').replace(/^export /gm,'')).join('\n')+'\n})();'
new Function(program)
const sha=createHash('sha256').update(program).digest('base64')
const page=load('app/page.html').replace('SCRIPT_DIGEST',sha).replace('/* STYLE */',()=>load('app/style.css')+'\n'+load('app/portal.css')).replace('/* APP */',()=>program)
write(new URL('index.html',import.meta.url),page)
console.log('index.html',page.length,'characters')
