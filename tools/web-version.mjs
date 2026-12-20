import {createHash} from 'node:crypto'

// Semantic release versions and artifact identity are independent. Stable
// digests make identical builds reproducible while changes to either the
// frontend or the bundled worker automatically change the displayed version.
export function webVersion(base,parts){
  if(typeof base!=='string'||!/^\d{1,7}\.\d{1,7}\.\d{1,7}$/.test(base))throw Error('Invalid website release version')
  if(!Array.isArray(parts)||!parts.every(x=>typeof x==='string'))throw Error('Invalid website build inputs')
  const digest=createHash('sha256').update(JSON.stringify([base,...parts])).digest('hex').slice(0,12)
  return {version:base,build:digest,display:base+'+'+digest}
}
