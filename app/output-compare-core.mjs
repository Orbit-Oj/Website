// Standalone deterministic text comparison; never evaluates, persists, or transmits input.
const OrbitOutputCompare=(()=>{
  'use strict';
  const LIMIT=200000, MODES=Object.freeze({exact:'字符精确',line:'逐行（忽略行尾空格 / Tab）',token:'空白 token'});
  const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  const point=(text,i)=>String.fromCodePoint(text.codePointAt(i));
  function firstChar(a,b){
    let x=0,y=0,ordinal=1;
    while(x<a.length&&y<b.length){const p=point(a,x),q=point(b,y);if(p!==q)return {x,y,ordinal};x+=p.length;y+=q.length;ordinal++;}
    return x===a.length&&y===b.length?null:{x,y,ordinal};
  }
  function* eachLine(text){
    let start=0;
    for(;;){const newline=text.indexOf('\n',start),end=newline<0?text.length:newline;let used=end;
      // Linear backwards trim, not a potentially repeated-search regexp.
      while(used>start&&(text[used-1]===' '||text[used-1]==='\t'))used--;
      yield {start,end:used,text:text.slice(start,used)};
      if(newline<0)return;start=newline+1;
    }
  }
  function* eachToken(text){for(const m of text.matchAll(/\S+/gu))yield {start:m.index,end:m.index+m[0].length,text:m[0]};}
  function stats(text){let chars=0,lines=1,tokens=0;for(const c of text){chars++;if(c==='\n')lines++;}for(const _ of eachToken(text))tokens++;return {utf16:text.length,characters:chars,lines,tokens};}
  function locate(text,offset){let pos=0,line=1,column=1;while(pos<offset){const c=point(text,pos);pos+=c.length;if(c==='\n'){line++;column=1;}else column++;}return {line,column};}
  const names=new Map([[' ','空格'],['\t','制表符'],['\n','换行 LF'],['\r','回车 CR'],['\u00a0','不间断空格'],['\u3000','全角空格']]);
  function unicode(c){return 'U+'+c.codePointAt(0).toString(16).toUpperCase().padStart(4,'0');}
  function visibly(text){let out='';for(const c of text){if(c===' ')out+='␠';else if(c==='\t')out+='⇥';else if(c==='\n')out+='↵';else if(c==='\r')out+='␍';else if(c==='\u00a0')out+='⍽';else if(c==='\u3000')out+='□';else if(/\s/u.test(c)||/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(c)||(c.length===1&&c.charCodeAt(0)>=0xd800&&c.charCodeAt(0)<=0xdfff))out+='⟦'+unicode(c)+'⟧';else out+=c;}return out;}
  function symbolLabel(symbol,missing){if(symbol===null)return missing;return (names.get(symbol)||'“'+visibly(symbol)+'”')+' · '+unicode(symbol);}
  function priorPoint(text,i){if(i<=0)return 0;let j=i-1;const lo=text.charCodeAt(j);if(j>0&&lo>=0xdc00&&lo<=0xdfff){const hi=text.charCodeAt(j-1);if(hi>=0xd800&&hi<=0xdbff)j--; }return j;}
  function context(text,offset,symbol,missing){let a=offset,b=offset+(symbol?.length||0);for(let n=0;n<24&&a>0;n++)a=priorPoint(text,a);for(let n=0;n<24&&b<text.length;n++)b+=point(text,b).length;
    return {before:(a>0?'…':'')+visibly(text.slice(a,offset)),focus:symbol===null?'⟨'+missing+'⟩':visibly(symbol),after:visibly(text.slice(offset+(symbol?.length||0),b))+(b<text.length?'…':'')};}
  function side(text,offset,end,missing,unit){const symbol=offset<end?point(text,offset):null,loc=locate(text,offset);
    return {...loc,offset,symbol,label:symbolLabel(symbol,missing),context:context(text,offset,symbol,missing),unitPreview:unit==null?null:short(unit)};}
  function short(s){let i=0,n=0;for(const c of s){if(n===64)break;i+=c.length;n++;}return visibly(s.slice(0,i))+(i<s.length?'…':'');}
  function compare(expected,actual,mode='exact'){
    if(typeof expected!=='string'||typeof actual!=='string'||!own(MODES,mode))throw new TypeError('对比内容或模式无效。');
    if(expected.length>LIMIT||actual.length>LIMIT)throw new RangeError('每侧最多 200,000 个 UTF-16 单元；请先缩减文本，未执行对比。');
    const base={mode,modeName:MODES[mode],originalEqual:expected===actual,stats:{expected:stats(expected),actual:stats(actual)}};
    if(mode==='exact'){
      const d=firstChar(expected,actual);if(!d)return {...base,equal:true,difference:null};
      return {...base,equal:false,difference:{kind:'character',ordinal:d.ordinal,insideUnit:d.ordinal,expected:side(expected,d.x,expected.length,'文本结束',null),actual:side(actual,d.y,actual.length,'文本结束',null)}};
    }
    const next=mode==='line'?eachLine:eachToken, e=next(expected),a=next(actual);let ordinal=1;
    for(;;){const x=e.next(),y=a.next();if(x.done&&y.done)return {...base,equal:true,difference:null};
      if(!x.done&&!y.done&&x.value.text===y.value.text){ordinal++;continue;}
      const xv=x.done?null:x.value,yv=y.done?null:y.value;
      const differing=firstChar(xv?.text??'',yv?.text??'')??{x:0,y:0,ordinal:1};
      const label=mode==='line'?'行结束':'token 结束';
      const build=(text,unit,delta)=>unit?side(text,unit.start+delta,unit.end,label,unit.text):side(text,text.length,text.length,'文本结束',null);
      return {...base,equal:false,difference:{kind:mode,ordinal,insideUnit:differing.ordinal,expected:build(expected,xv,differing.x),actual:build(actual,yv,differing.y)}};
    }
  }
  function title(result){const d=result.difference;if(!d)return '按所选模式内容一致';return d.kind==='character'?'首次不同：第 '+d.ordinal+' 个字符':d.kind==='line'?'首次不同：第 '+d.ordinal+' 行（行内第 '+d.insideUnit+' 个字符）':'首次不同：第 '+d.ordinal+' 个 token（内部第 '+d.insideUnit+' 个字符）';}
  function report(result){const lines=['Orbit OJ · 本机输出对比','模式：'+result.modeName,result.equal?'结果：一致':'结果：不同',title(result)];if(result.equal&&!result.originalEqual)lines.push('原文本不同；所选规则忽略了空白差异。');if(result.difference){for(const [key,label] of [['expected','预期'],['actual','实际']]){const s=result.difference[key];lines.push(label+'：原文本第 '+s.line+' 行，第 '+s.column+' 列；'+s.label,label+'上下文：'+s.context.before+'【'+s.context.focus+'】'+s.context.after);}}lines.push('这是文本比较，不是正式评测。');return lines.join('\n');}
  return Object.freeze({LIMIT,MODES,compare,title,report});
})();

export { OrbitOutputCompare }
