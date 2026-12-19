// Device-local envelope. Never persist the passphrase, key or clear credential.
export const deviceCredentialKey='orbit.credential.v1'
const deviceKdfRounds=600000
const deviceAad=new TextEncoder().encode('Orbit OJ / device credential / v1')
const deviceEncode=bytes=>btoa(String.fromCharCode(...bytes))
const deviceDecode=(value,max)=>{
  if(typeof value!=='string'||value.length>Math.ceil(max/3)*4||!/^[A-Za-z0-9+/]+={0,2}$/.test(value))throw new Error('Invalid envelope')
  const bytes=Uint8Array.from(atob(value),c=>c.charCodeAt(0))
  if(deviceEncode(bytes)!==value||bytes.length>max)throw new Error('Invalid envelope')
  return bytes
}
export const isOrbitCredential=value=>typeof value==='string'&&/^github_pat_[A-Za-z0-9_]{1,512}$/.test(value)
async function deviceCredentialCryptoKey(passphrase,salt){
  const material=await crypto.subtle.importKey('raw',new TextEncoder().encode(passphrase),'PBKDF2',false,['deriveKey'])
  return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:deviceKdfRounds},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
}
export async function prepareDeviceCredential(credential,passphrase){
  if(!isOrbitCredential(credential))throw new Error('请使用细粒度 GitHub Token')
  if(typeof passphrase!=='string'||passphrase.length<12||passphrase.length>256)throw new Error('解锁口令需要 12–256 个字符')
  const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12))
  const key=await deviceCredentialCryptoKey(passphrase,salt)
  const ciphertext=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:deviceAad,tagLength:128},key,new TextEncoder().encode(credential)))
  return {envelope:JSON.stringify({v:1,salt:deviceEncode(salt),iv:deviceEncode(iv),data:deviceEncode(ciphertext)}),key}
}
export async function openDeviceCredential(envelope,passphrase){
  try{
    if(typeof envelope!=='string'||envelope.length>1024||typeof passphrase!=='string'||passphrase.length<12||passphrase.length>256)throw new Error()
    const {v,salt:encodedSalt,iv:encodedIv,data}=JSON.parse(envelope)
    if(v!==1)throw new Error()
    const salt=deviceDecode(encodedSalt,16),iv=deviceDecode(encodedIv,12),ciphertext=deviceDecode(data,539)
    if(salt.length!==16||iv.length!==12||ciphertext.length<28)throw new Error()
    const key=await deviceCredentialCryptoKey(passphrase,salt)
    const decoded=new TextDecoder('utf-8',{fatal:true}).decode(await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:deviceAad,tagLength:128},key,ciphertext))
    if(!isOrbitCredential(decoded))throw new Error()
    return {credential:decoded,key}
  }catch{throw new Error('解锁失败：口令不对，或本机保存的数据已损坏。')}
}
export async function sealDeviceCredential(credential,passphrase){
  return (await prepareDeviceCredential(credential,passphrase)).envelope
}
export async function unsealDeviceCredential(envelope,passphrase){
  return (await openDeviceCredential(envelope,passphrase)).credential
}

// No plaintext token is stored. The same browser origin can still use this key.
const autoCredentialAad=new TextEncoder().encode('Orbit OJ / automatic device credential / v1')
export async function makeAutomaticCredential(credential,key){
  if(!isOrbitCredential(credential))throw new Error('请使用细粒度 GitHub Token')
  key??=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt'])
  if(key.extractable||key.algorithm.name!=='AES-GCM'||key.algorithm.length!==256)throw new Error('本机密钥无效')
  const iv=crypto.getRandomValues(new Uint8Array(12))
  const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:autoCredentialAad},key,new TextEncoder().encode(credential))
  return {v:1,key,iv,data}
}
export async function readAutomaticCredential(record){
  if(record?.v!==1||!record.key||record.key.extractable||record.iv?.byteLength!==12||record.data?.byteLength<28||record.data?.byteLength>539)throw new Error('本机凭证格式无效')
  const raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:record.iv,additionalData:autoCredentialAad},record.key,record.data)
  const credential=new TextDecoder('utf-8',{fatal:true}).decode(raw)
  if(!isOrbitCredential(credential))throw new Error('本机凭证格式无效')
  return credential
}
export function localAutomaticCredential(action='read',value){
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open('orbit-local-device-login',1)
    req.onupgradeneeded=()=>req.result.createObjectStore('vault')
    req.onerror=()=>reject(req.error)
    let blocked=false
    req.onblocked=()=>{blocked=true;reject(new Error('本机凭证库暂不可用'))}
    req.onsuccess=()=>{
      const db=req.result
      if(blocked){db.close();return}
      db.onversionchange=()=>db.close()
      let tx
      try{
        tx=db.transaction('vault',action==='read'?'readonly':'readwrite')
        const store=tx.objectStore('vault')
        const result=action==='read'?store.get('active'):action==='write'?store.put(value,'active'):store.delete('active')
        tx.oncomplete=()=>{db.close();resolve(result.result)}
        tx.onabort=()=>{db.close();reject(tx.error??new Error('本机存储操作失败'))}
      }catch(e){try{tx?.abort()}catch{}db.close();reject(e)}
    }
  })
}

// Separate origin-scoped storage for trusted OAuth mailbox devices, one record per
// verified GitHub identity. The key is non-extractable; the private key is wrapped.
export function localOAuthMailbox(action,id,value){
  if(!['read','write','delete'].includes(action)||typeof id!=='string'||!/^[1-9]\d{0,30}$/.test(id))return Promise.reject(new Error('信箱身份无效'))
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open('orbit-oauth-local-mailbox',1)
    let blocked=false
    req.onupgradeneeded=()=>req.result.createObjectStore('vault')
    req.onerror=()=>reject(req.error)
    req.onblocked=()=>{blocked=true;reject(new Error('本机信箱存储暂不可用'))}
    req.onsuccess=()=>{
      const db=req.result
      if(blocked){db.close();return}
      db.onversionchange=()=>db.close()
      let tx
      try{
        tx=db.transaction('vault',action==='read'?'readonly':'readwrite')
        const store=tx.objectStore('vault')
        const row=action==='read'?store.get(id):action==='write'?store.put(value,id):store.delete(id)
        tx.oncomplete=()=>{db.close();resolve(row.result)}
        tx.onabort=()=>{db.close();reject(tx.error??new Error('本机信箱存储操作失败'))}
      }catch(e){try{tx?.abort()}catch{}db.close();reject(e)}
    }
  })
}
