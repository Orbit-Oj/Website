import {readFileSync as read} from 'node:fs'
import {createHash} from 'node:crypto'

const vendor=name=>read(new URL('../vendor/'+name,import.meta.url),'utf8')
function vendorRuntime(variable,license,source){
  return '/* '+vendor(license)+' */\nconst '+variable+'=(()=>{const module={exports:{}},exports=module.exports;\n'+vendor(source)+'\nreturn module.exports})()\n'
}
export const statementVendors=vendorRuntime('orbitMath','KaTeX-LICENSE.txt','katex.min.js')+
  vendorRuntime('orbitMarkdown','markdown-it-LICENSE.txt','markdown-it.min.js')
export const statementRuntime='(()=>{\n"use strict";\n'+statementVendors+
  'Object.defineProperty(globalThis,"__orbitStatementRuntime",{value:Object.freeze({math:orbitMath,markdown:orbitMarkdown}),configurable:true});\n})();\n'
const hash=createHash('sha256').update(statementRuntime).digest()
export const statementRuntimeName='statement-renderer-'+hash.toString('hex')+'.js'
export const statementRuntimeHash='sha256-'+hash.toString('base64')
