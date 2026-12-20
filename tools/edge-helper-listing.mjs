export function edgeHelperStoreURL(value=''){
  if(value==='')return ''
  if(!/^https:\/\/microsoftedge\.microsoft\.com\/addons\/detail\/(?:[a-z0-9-]{1,128}\/)?[a-p]{32}$/.test(value))
    throw Error('ORBIT_EDGE_HELPER_STORE_URL must be the published Microsoft Edge Add-ons detail URL')
  return value
}
