import {readFileSync as read, writeFileSync as write} from 'node:fs'
import {createHash} from 'node:crypto'
import {dirname,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {webVersion} from './tools/web-version.mjs'
import {edgeHelperStoreURL} from './tools/edge-helper-listing.mjs'
import {mkdirSync} from 'node:fs'
import {statementVendors,statementRuntimeName,statementRuntimeHash} from './tools/statement-runtime.mjs'
const load=path=>read(new URL(path,import.meta.url),'utf8')
const mainOutput=fileURLToPath(new URL('index.html',import.meta.url))
const args=process.argv.slice(2)
if(args.length&&(args.length!==2||args[0]!=='--auth-v2-read'||!args[1].endsWith('.html')))throw Error('Usage: node build.mjs [--auth-v2-read /temporary/output.html]')
const orbitReadPreview=args.length===2,output=orbitReadPreview?resolve(args[1]):mainOutput
if(orbitReadPreview&&output===mainOutput)throw Error('OAuth read preview must not overwrite the legacy index.html')
const modules=['lib/core.mjs','lib/mail.mjs','lib/github.mjs','lib/catalog.mjs','lib/credentials.mjs','lib/orbit-v2.mjs','app/ide.mjs','app/output-compare-core.mjs','app/output-compare.mjs','app/ui.mjs','app/network-mode.mjs','app/statements.mjs','app/packs.mjs','app/remote.mjs','app/admin.mjs','app/member-permissions.mjs','app/managed-mail.mjs','app/tickets.mjs','app/member-profiles.mjs','app/portal.mjs']
const split=orbitReadPreview&&process.env.ORBIT_SPLIT_RENDERER==='1'
const runtime=split?{path:'/'+statementRuntimeName,integrity:statementRuntimeHash}:null
const vendorCode=split?'let orbitMath=null,orbitMarkdown=null;\n':statementVendors
const watchdog=split?load('app/shell-watchdog.js'):''
const fastIndexSha=orbitReadPreview&&/^[a-f0-9]{64}$/.test(process.env.ORBIT_FAST_INDEX_SHA256||'')?process.env.ORBIT_FAST_INDEX_SHA256:''
const starterRaw=orbitReadPreview?(process.env.ORBIT_FAST_INDEX_STARTER||'[]'):'[]'
if(Buffer.byteLength(starterRaw)>96*1024)throw Error('Public starter index too large')
const starter=JSON.parse(starterRaw)
if(!Array.isArray(starter)||starter.length>1000)throw Error('Invalid public starter index')
const starterJS=JSON.stringify(starter).replace(/</g,'\\u003c')
const edgeStoreListing=orbitReadPreview?edgeHelperStoreURL(process.env.ORBIT_EDGE_HELPER_STORE_URL):''
const programBody='(()=>{\n"use strict";\n'+vendorCode+'const orbitStatementBundle='+JSON.stringify(runtime)+';\nconst orbitReadPreview='+JSON.stringify(orbitReadPreview)+';\nconst edgeStoreListing='+JSON.stringify(edgeStoreListing)+';\nconst fastPublicIndexSha='+JSON.stringify(fastIndexSha)+';\nconst fastPublicStarter='+starterJS+';\nconst seeds='+load('app/seeds.json')+';\n'+modules.map(m=>
  load(m).replace(/^import .*$/gm,'').replace(/^export /gm,'')).join('\n')+'\n})();'
const css=load('app/style.css')+'\n'+load('app/portal.css')+'\n'+load('app/network-mode.css')
const shell=load('app/page.html')
const deploymentDigest=orbitReadPreview?process.env.ORBIT_DEPLOYMENT_SHA256||'':''
const version=webVersion(JSON.parse(load('app/version.json')).version,[programBody,css,shell,watchdog,statementRuntimeHash,deploymentDigest])
const program=programBody.replace('const orbitStatementBundle=',()=> 'const orbitWebVersion='+JSON.stringify(version)+';\nconst orbitStatementBundle=')
new Function(program)
const sha=createHash('sha256').update(program).digest('base64')
const extraHashes=split?" '"+statementRuntimeHash+"' 'sha256-"+createHash('sha256').update(watchdog).digest('base64')+"'":''
const page=shell.replace('SCRIPT_DIGEST',sha).replace(' EXTRA_SCRIPT_HASHES',extraHashes)
  .replace('<!-- EARLY_SCRIPT -->',()=>split?'<script>'+watchdog+'</script>':'')
  .replace('/* STYLE */',()=>css).replace('/* APP */',()=>program)
if(orbitReadPreview)mkdirSync(dirname(output),{recursive:true})
write(output,page)
console.log(orbitReadPreview?'OAuth read preview':'index.html',page.length,'characters · v'+version.display)

