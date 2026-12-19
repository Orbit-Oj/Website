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
