import {check,b64,bytes,enc,dec,rsa,publicKey,uuid,channel,request} from './core.mjs'
const subtle=crypto.subtle
const rand=n=>crypto.getRandomValues(new Uint8Array(n))
const gcm=(iv,aad)=>({name:'AES-GCM',iv,additionalData:enc.encode(aad),tagLength:128})
async function wrappingKey(password,salt){
  check(password.length>=12,'信箱口令至少 12 个字符')
  const k=await subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveKey'])
  return subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:600000},k,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
}
export async function makeMailbox(id,password) {
  const keys=await subtle.generateKey({...rsa,modulusLength:2048,publicExponent:new Uint8Array([1,0,1])},true,['encrypt','decrypt'])
  const pub=b64(await subtle.exportKey('spki',keys.publicKey))
  const salt=rand(16),iv=rand(12)
  const cipher=await subtle.encrypt(gcm(iv,'orbit-key:v1:'+id+':'+pub),await wrappingKey(password,salt),await subtle.exportKey('pkcs8',keys.privateKey))
  return {version:1,id,pub,salt:b64(salt),iv:b64(iv),cipher:b64(cipher)}
}
export async function unlock(bundle,id,password,pub){
  check(bundle?.version===1&&bundle.id===id&&(!pub||bundle.pub===pub),'信箱备份不匹配')
  try{
    const pk=await subtle.decrypt(gcm(bytes(bundle.iv),'orbit-key:v1:'+id+':'+bundle.pub),
      await wrappingKey(password,bytes(bundle.salt)),bytes(bundle.cipher))
    return await subtle.importKey('pkcs8',pk,rsa,false,['decrypt'])
  }catch{throw Error('口令错误或备份损坏')}
}
const associated=(thread,id,by,ids)=>JSON.stringify(['orbit-mail-v1',thread,id,by,ids])
export async function seal(keys,actor,users,text,thread,topic=''){
  const ids=[...new Set([actor,...users])].sort()
  check(text.trim()&&text.length<=3500&&topic.length<=40,'消息为空或过长')
  check(ids.length>=2&&ids.length<=16&&ids.every(uid=>keys[uid]),'请选择已开通信箱的成员，最多 16 人')
  const id=uuid()
  thread=thread||channel(ids,id)
  const iv=rand(12),k=await subtle.generateKey({name:'AES-GCM',length:256},true,['encrypt'])
  const raw=await subtle.exportKey('raw',k)
  const wrapped={}
  for(const uid of ids) wrapped[uid]=b64(await subtle.encrypt({name:'RSA-OAEP'},await publicKey(keys[uid]),raw))
  const body=b64(await subtle.encrypt(gcm(iv,associated(thread,id,actor,ids)),k,enc.encode(JSON.stringify({text,topic}))))
  return request('send',{thread,ids,box:{body,wrapped,iv:b64(iv)}},id)
}
export async function openLetter(key,uid,thread,ids,message,box){
  check(ids.includes(uid)&&box.wrapped[uid],'没有这封信的收件密钥')
  const raw=await subtle.decrypt({name:'RSA-OAEP'},key,bytes(box.wrapped[uid]))
  const k=await subtle.importKey('raw',raw,'AES-GCM',false,['decrypt'])
  return JSON.parse(dec.decode(await subtle.decrypt(gcm(bytes(box.iv),associated(thread,message.id,message.by,ids)),k,bytes(box.body))))
}
