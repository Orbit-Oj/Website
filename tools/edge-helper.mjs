import {readFile,lstat,writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {resolve} from 'node:path'
import {crc32,deflateSync} from 'node:zlib'
import {writeHelperZip} from '../auth-v2/helper-package.mjs'

const source=new URL('../extension/',import.meta.url)
async function load(file){
  const url=new URL(file,source), stat=await lstat(url)
  if(!stat.isFile()||stat.size>256*1024)throw Error('Invalid Edge Helper input '+file)
  return readFile(url)
}
function replaceOnce(text,from,to){
  if(text.split(from).length!==2)throw Error('Review Edge Store variant for changes to '+from)
  return text.replace(from,to)
}
export function orbitIcon(n){
  // Rasterize the project’s orbit-ring motif at the manifest icon dimensions.
  const pixels=Buffer.alloc(n*(1+4*n))
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const px=(x+.5)/n*40,py=(y+.5)/n*40,dx=px-20,dy=py-20
    const along=dx*.788-dy*.616, across=dx*.616+dy*.788
    const ring=Math.abs(Math.hypot(along/18,across/6.3)-1)<.14
    const earth=Math.hypot(dx,dy)<12
    const star=Math.hypot(px-30,py-7)
    const color=star<3.3?[255,179,49,255]:star<4.25?[255,255,255,255]:
      ring&&earth?[255,255,255,255]:earth||ring?[67,91,235,255]:[0,0,0,0]
    pixels.set(color,y*(1+4*n)+1+x*4)
  }
  function chunk(tag,data){
    const name=Buffer.from(tag), size=Buffer.alloc(4),crc=Buffer.alloc(4)
    size.writeUInt32BE(data.length);crc.writeUInt32BE(crc32(Buffer.concat([name,data])))
    return Buffer.concat([size,name,data,crc])
  }
  const header=Buffer.alloc(13)
  header.writeUInt32BE(n);header.writeUInt32BE(n,4);header[8]=8;header[9]=6
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(pixels)),chunk('IEND',Buffer.alloc(0))])
}

export async function buildEdgeHelper(output){
  const manifest=JSON.parse(await load('manifest.json'))
  manifest.name='Orbit OJ Helper'
  manifest.version='0.9.0'
  manifest.description='连接 Orbit OJ 与原评测站。协助练习提交，并在你确认后读取本人已登录原站的评测结果。'
  if(JSON.stringify(manifest.permissions)!=='["storage","tabs","scripting"]')throw Error('Review Edge permissions')
  manifest.permissions=['storage','tabs']
  const luoguHost='https://www.luogu.com.cn/*'
  manifest.host_permissions=manifest.host_permissions.filter(host=>host!==luoguHost)
  manifest.content_scripts=manifest.content_scripts.filter(spec=>!spec.js?.includes('luogu.js'))
  for(const spec of manifest.content_scripts)spec.matches=spec.matches.filter(host=>host!==luoguHost)
  manifest.homepage_url='https://orbit-oj-auth-lab.pages.dev/app'
  manifest.icons=Object.fromEntries([16,32,48,128].map(n=>[n,'icon-'+n+'.png']))
  manifest.action.default_title='Orbit OJ Helper'
  manifest.action.default_icon=manifest.icons
  const bridgeSpec=manifest.content_scripts.find(s=>s.js?.includes('bridge.js'))
  if(!bridgeSpec?.matches.includes('https://orbit-oj-auth-lab.pages.dev/app*'))throw Error('Review Orbit bridge hosts')
  bridgeSpec.matches=['https://orbit-oj-auth-lab.pages.dev/app*']

  let bridge=(await load('bridge.js')).toString('utf8')
  bridge=replaceOnce(bridge,'protocol:1,version:','protocol:1,edition:\'edge-store\',version:')
  for(const action of ['REQUEST','CONTROL','YBT_RESULTS']){
    const old='ORBIT_OJ_'+action, next='ORBIT_OJ_EDGE_STORE_'+action
    if(!bridge.includes(old))throw Error('Review Edge bridge message '+old)
    bridge=bridge.replaceAll(old,next)
  }
  let background=(await load('background.js')).toString('utf8')
  background=replaceOnce(background,"import {handleVaultMessage} from './vault-service.mjs'\n",'')
  background=replaceOnce(background,"    if(message.type==='vault')return handleVaultMessage(message,sender)\n",'')

  const files=new Map([
    ['manifest.json',Buffer.from(JSON.stringify(manifest,null,2)+'\n')],
    ['bridge.js',Buffer.from(bridge)],
    ['background.js',Buffer.from(background)],
    ['popup.html',await load('edge-popup.html')],
  ])
  for(const file of ['protocol.mjs','runner.js','ybt-visible.js'])files.set(file,await load(file))
  for(const n of [16,32,48,128])files.set('icon-'+n+'.png',orbitIcon(n))
  for(const field of manifest.content_scripts)for(const file of field.js)if(!files.has(file))throw Error('Unreviewed Edge content script '+file)
  return writeHelperZip(output,[...files])
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [output,logo,...extra]=process.argv.slice(2)
  if(!output?.endsWith('.zip')||logo&&!logo.endsWith('.png')||extra.length)
    throw Error('Usage: node tools/edge-helper.mjs /output/Orbit-OJ-Helper-Edge.zip [/output/listing-logo.png]')
  await buildEdgeHelper(output)
  if(logo)await writeFile(logo,orbitIcon(300))
}
