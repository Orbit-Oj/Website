
import {readFile,lstat,writeFile} from 'node:fs/promises';
import {deflateRawSync,crc32} from 'node:zlib';

export const helperPackageName='orbit-oj-helper.zip';
const filenames=Object.freeze(['README.md','background.js','bridge.js','luogu.js','manifest.json','popup.html','popup.js','protocol.mjs','runner.js','vault-crypto.mjs','vault-fill.mjs','vault-service.mjs']);
export async function buildHelperPackage(output,source=new URL('../extension/',import.meta.url)){
  const manifest=JSON.parse(await readFile(new URL('manifest.json',source),'utf8'));
  const hasYbtVisible=manifest.content_scripts?.some(script=>script.js?.includes('ybt-visible.js'));
  const entries=hasYbtVisible?[...filenames,'ybt-visible.js']:filenames;
  const files=await Promise.all(entries.map(async file=>{
    const url=new URL(file,source),stat=await lstat(url);
    if(!stat.isFile()||stat.size>256*1024)throw Error('Invalid helper package entry '+file);
    return [file,await readFile(url)];
  }));
  return writeHelperZip(output,files);
}
export async function writeHelperZip(output,entries){
  const local=[],directory=[];
  let offset=0;
  for(const [file,original] of entries){
    if(!/^[A-Za-z0-9][A-Za-z0-9.-]{0,63}$/.test(file)||!Buffer.isBuffer(original)||original.length>256*1024)
      throw Error('Invalid helper package entry '+file);
    const name=Buffer.from(file), data=deflateRawSync(original), crc=crc32(original);
    const meta=Buffer.alloc(26);
    meta.writeUInt16LE(20,0); // minimum reader version
    meta.writeUInt16LE(8,4); // DEFLATE
    meta.writeUInt16LE(33,8); // fixed MS-DOS date: 1980-01-01
    meta.writeUInt32LE(crc,10);meta.writeUInt32LE(data.length,14);meta.writeUInt32LE(original.length,18);
    meta.writeUInt16LE(name.length,22);
    const head=Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50);meta.copy(head,4);
    local.push(head,name,data);
    const record=Buffer.alloc(46);
    record.writeUInt32LE(0x02014b50);
    record.writeUInt16LE(20,4);meta.copy(record,6);record.writeUInt32LE(offset,42);
    directory.push(record,name);
    offset+=head.length+name.length+data.length;
  }
  const index=Buffer.concat(directory), end=Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);
  end.writeUInt32LE(index.length,12);end.writeUInt32LE(offset,16);
  const zip=Buffer.concat([...local,index,end]);
  await writeFile(output,zip);
  return zip;
}
