import {readFile} from 'node:fs/promises'
import {runInNewContext} from 'node:vm'
import test from 'node:test'
import assert from 'node:assert/strict'
import { normalize } from '../lib/core.mjs'
const script=await readFile(new URL('../extension/ybt-visible.js',import.meta.url),'utf8')
const fn=runInNewContext(script+'\nownYbtVisibleRows',{getComputedStyle:()=>({visibility:'visible'})})
const cell=(t,hidden=false)=>({innerText:t,textContent:t,getClientRects:()=>hidden?[]:[{}]})
const cells=(...strings)=>({cells:strings.map(s=>typeof s==='string'?cell(s):s),getClientRects:()=>[{}]})
const header=cells('用户名','运行编号','题目号','评测结果（以下信息点击展开）','语言','代码长度','提交时间')
const row=(uid,rid,status,task='1006')=>cells(uid,rid,task,status,'G++14','177 Bytes','2026-12-20 10:00:00')
const parse=rows=>JSON.parse(JSON.stringify(fn({querySelectorAll:()=>[{getClientRects:()=>[{}],rows}]},'Uid1234')))
test('only reads matching UID and emits normalized public metadata; ignores transient rows',()=>{
  const result=parse([header,row('Uid1234','42','通过 100分测试点1: 答案正确'),row('Uid12345','46','通过 100分'),row('Uid1234','47','正在评测'),row('Uid1234','48','未通过 50分'),row('Uid1234','49','编译错误')])
  assert.ok(result.found)
  assert.deepEqual(result.rows.map(r=>r.rid),['42','48','49'])
  assert.equal(normalize('ybt','Uid1234',result.rows[0]).result,'AC')
  assert.equal(normalize('ybt','Uid1234',result.rows[1]).score,50)
  assert.equal(normalize('ybt','Uid1234',result.rows[2]).result,'CE')
  assert.deepEqual(Object.keys(result.rows[0]).sort(),['language','result','rid','score','task','time'])
})
test('fails closed without header and excludes hidden, invalid or unrelated rows',()=>{
  assert.equal(parse([row('Uid1234','42','通过 100分')]).found,false)
  assert.deepEqual(parse([header,row(cell('Uid1234',true),'42','通过 100分'),row('Uid1234','42','通过 50分'),row('Uid1234','42','通过 100分','YBTB1'),row('Uid1234','42','通过 100分'),row('Uid1234','42','通过 100分')]).rows.map(r=>r.rid),['42'])
})
