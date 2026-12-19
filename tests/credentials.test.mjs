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
