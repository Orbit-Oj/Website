import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {webVersion} from '../tools/web-version.mjs'
test('website version is valid, deterministic, and automatically changes with published content',()=>{
  const version=JSON.parse(readFileSync(new URL('../app/version.json',import.meta.url))).version
  const inputs=['frontend','css','shell','watchdog','renderer','worker']
  const a=webVersion(version,inputs)
  assert.match(a.display,/^\d+\.\d+\.\d+\+[0-9a-f]{12}$/)
  assert.deepEqual(webVersion(version,inputs),a)
  for(let i=0;i<inputs.length;i++){
    const next=[...inputs];next[i]+=' changed'
    assert.notEqual(webVersion(version,next).display,a.display)
  }
  assert.throws(()=>webVersion('invalid',inputs))
  const generated=readFileSync(new URL('../index.html',import.meta.url),'utf8')
  assert.match(generated,/const orbitWebVersion=\{"version":"[\d.]+","build":"[a-f0-9]{12}","display":"[\d.]+\+[a-f0-9]{12}"\}/)
  assert.doesNotMatch(generated,/const VERSION='0\.5\.0'/)
})
