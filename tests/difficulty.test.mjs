import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {lgLevels, luoguDifficultyTone} from '../lib/catalog.mjs'

test('Luogu difficulty tiers use the exact current badge colors',()=>{
  const style=readFileSync(new URL('../app/style.css',import.meta.url),'utf8')
  const expected=['lg-gray','lg-red','lg-orange','lg-yellow','lg-green','lg-cyan','lg-blue','lg-purple','lg-black']
  const colors=['bfbfbf','fe4c61','f39c11','ffc116','52c41a','13c2c2','3498db','9d3dcf','0e1d69']
  assert.deepEqual(lgLevels.map(luoguDifficultyTone),expected)
  expected.forEach((tone,i)=>assert.ok(style.includes('.chip-'+tone+'{--chip-bg:#'+colors[i]+'}')))
  assert.equal(luoguDifficultyTone('普及−'),'lg-orange')
  assert.equal(luoguDifficultyTone('提高＋／省选－'),'lg-blue')
  assert.equal(luoguDifficultyTone('未定级'),'lg-gray')
})
