// Local-only authenticated encryption. Never send a vault record or key to a website.
export const VAULT_VERSION=1
export const VAULT_ITERATIONS=600000
export const PROVIDERS=Object.freeze({
  cf:{name:'Codeforces',origin:'https://codeforces.com',login:'/enter'},
  at:{name:'AtCoder',origin:'https://atcoder.jp',login:'/login'},
  ybt:{name:'一本通',origin:'https://ybt.ssoier.cn',login:'/login0.php'},
})
const enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true})
const aad=enc.encode('Orbit OJ local vault / v1 / PBKDF2-SHA256 / AES-256-GCM')
const base64=b=>btoa(String.fromCharCode(...b))
function bytes(s,n,max=n){
  if(typeof s!=='string'||s.length>Math.ceil(max/3)*4||!/^[A-Za-z0-9+/]+={0,2}$/.test(s))throw Error('保险库格式无效')
  const b=Uint8Array.from(atob(s),x=>x.charCodeAt(0))
  if(b.length<n||b.length>max||base64(b)!==s)throw Error('保险库格式无效')
  return b
}
const own=(o,k)=>o&&Object.hasOwn(o,k)
export const isProvider=p=>typeof p==='string'&&own(PROVIDERS,p)
export function loginProvider(url){
  try{
    const u=new URL(url)
    if(u.username||u.password||u.protocol!=='https:')return null
    return Object.keys(PROVIDERS).find(k=>u.origin===PROVIDERS[k].origin&&u.pathname===PROVIDERS[k].login)||null
  }catch{return null}
}
function validText(s,max){return typeof s==='string'&&s.length>0&&s.length<=max&&!/[\x00-\x1f\x7f]/.test(s)}
export function validateCredential(entry){
  if(!entry||typeof entry!=='object'||Object.keys(entry).length!==3||!['provider','username','password'].every(k=>own(entry,k))||
    !isProvider(entry.provider)||!validText(entry.username,128)||!validText(entry.password,1024))throw Error('请选择支持的原站并填写有效账号密码')
  return {provider:entry.provider,username:entry.username,password:entry.password}
}
function entries(value){
  if(!Array.isArray(value)||value.length>Object.keys(PROVIDERS).length)throw Error('保险库格式无效')
  const result=value.map(validateCredential)
  if(new Set(result.map(x=>x.provider)).size!==result.length)throw Error('保险库包含重复平台')
  return result
}
function record(data){
  if(!data||typeof data!=='object'||Object.keys(data).length!==5||
    data.version!==VAULT_VERSION||data.iterations!==VAULT_ITERATIONS)throw Error('保险库版本不支持或数据损坏')
  return {salt:bytes(data.salt,16),iv:bytes(data.iv,12),ciphertext:bytes(data.ciphertext,16,24000)}
}
async function derive(pass,salt){
  if(typeof pass!=='string'||pass.length<12||pass.length>256)throw Error('独立解锁口令至少 12 个字符，最多 256 个字符')
  const raw=enc.encode(pass)
  try{
    const key=await crypto.subtle.importKey('raw',raw,'PBKDF2',false,['deriveKey'])
    return await crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:VAULT_ITERATIONS},
      key,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
  }finally{raw.fill(0)}
}
export async function sealVault(key,salt,value){
  const data=entries(value),iv=crypto.getRandomValues(new Uint8Array(12)),raw=enc.encode(JSON.stringify(data))
  try{
    const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad,tagLength:128},key,raw)
    return {version:VAULT_VERSION,iterations:VAULT_ITERATIONS,salt:base64(salt),iv:base64(iv),ciphertext:base64(new Uint8Array(ciphertext))}
  }finally{raw.fill(0)}
}
export async function createVault(pass){
  const salt=crypto.getRandomValues(new Uint8Array(16)),key=await derive(pass,salt)
  return {key,salt,entries:[],record:await sealVault(key,salt,[])}
}
export async function unlockVault(data,pass){
  const {salt,iv,ciphertext}=record(data),key=await derive(pass,salt)
  let raw
  try{
    raw=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:aad,tagLength:128},key,ciphertext))
    return {key,salt,entries:entries(JSON.parse(dec.decode(raw)))}
  }catch{throw Error('解锁口令错误或保险库数据损坏')}
  finally{raw?.fill(0)}
}
