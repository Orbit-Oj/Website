import {test} from 'node:test'
import assert from 'node:assert/strict'
import {deviceCredentialKey, isOrbitCredential, sealDeviceCredential, unsealDeviceCredential} from '../lib/credentials.mjs'

const token='github_pat_fixture_ONLY_for_testing_2026'
const pass='Only a synthetic test passphrase'
test('remember-device envelope is randomized, authenticated and round-trips with a separate passphrase',async()=>{
  const [first,second]=await Promise.all([sealDeviceCredential(token,pass),sealDeviceCredential(token,pass)])
  const a=JSON.parse(first),b=JSON.parse(second)
  assert.equal(deviceCredentialKey,'orbit.credential.v1')
  assert.deepEqual(Object.keys(a),['v','salt','iv','data'])
  assert.notEqual(a.salt,b.salt)
  assert.notEqual(a.iv,b.iv)
  assert.ok(!first.includes(token)&&!first.includes(pass))
  const bytes=Buffer.from(a.data,'base64')
  bytes[0]^=1
  const corrupt=JSON.stringify({...a,data:bytes.toString('base64')})
  const [restored]=await Promise.all([
    unsealDeviceCredential(first,pass),
    assert.rejects(unsealDeviceCredential(first,'wrong passphrase value'),/解锁失败/),
    assert.rejects(unsealDeviceCredential(corrupt,pass),/解锁失败/),
    assert.rejects(unsealDeviceCredential(first.replace('"v":1','"v":9'),pass),/解锁失败/)
  ])
  assert.equal(restored,token)
})
test('remember-device encryption refuses weak input and malformed credentials',async()=>{
  assert.equal(isOrbitCredential('ghp_fixture'),false)
  assert.equal(isOrbitCredential('github_pat_'+ 'x'.repeat(513)),false)
  await assert.rejects(sealDeviceCredential(token,'short'),/12–256/)
  await assert.rejects(sealDeviceCredential('not a token',pass),/细粒度/)
})

test('mailbox device cache restores a non-exportable key only under the matching account and vault',async()=>{
  const {prepareDeviceCredential,openDeviceCredential}=await import('../lib/credentials.mjs')
  const {makeMailbox,rememberMailboxOnDevice,restoreMailboxOnDevice}=await import('../lib/mail.mjs')
  const mailPassword='Only a synthetic mailbox password'
  const [vault,bundle]=await Promise.all([prepareDeviceCredential(token,pass),makeMailbox('123',mailPassword)])
  const remembered=await rememberMailboxOnDevice(bundle,'123',mailPassword,bundle.pub,vault.key)
  assert.equal(remembered.key.extractable,false)
  assert.ok(remembered.envelope&&!remembered.envelope.includes(mailPassword))
  const reopened=await openDeviceCredential(vault.envelope,pass)
  const restored=await restoreMailboxOnDevice(remembered.envelope,'123',bundle.pub,reopened.key)
  assert.equal(restored.extractable,false)
  const ephemeral=await crypto.subtle.importKey('spki',Buffer.from(bundle.pub,'base64'),{name:'RSA-OAEP',hash:'SHA-256'},false,['encrypt'])
  const cipher=await crypto.subtle.encrypt({name:'RSA-OAEP'},ephemeral,new Uint8Array([5,12]))
  assert.deepEqual(new Uint8Array(await crypto.subtle.decrypt({name:'RSA-OAEP'},restored,cipher)),new Uint8Array([5,12]))
  await assert.rejects(restoreMailboxOnDevice(remembered.envelope,'456',bundle.pub,reopened.key))
  const replacement=await prepareDeviceCredential(token,pass)
  await assert.rejects(restoreMailboxOnDevice(remembered.envelope,'123',bundle.pub,replacement.key))
})

test('automatic credential uses a non-exportable key and detects altered ciphertext',async()=>{
  const {makeAutomaticCredential,readAutomaticCredential,openDeviceCredential}=await import('../lib/credentials.mjs')
  const record=await makeAutomaticCredential(token)
  assert.equal(record.key.extractable,false)
  assert.equal(await readAutomaticCredential(structuredClone(record)),token)
  const altered=structuredClone(record)
  new Uint8Array(altered.data)[0]^=1
  await assert.rejects(readAutomaticCredential(altered))
  const old=await openDeviceCredential(await sealDeviceCredential(token,pass),pass)
  const migrated=await makeAutomaticCredential(old.credential,old.key)
  assert.equal(await readAutomaticCredential(migrated),token)
  assert.equal(migrated.key,old.key)
})
