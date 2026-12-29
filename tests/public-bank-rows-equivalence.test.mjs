import {readFileSync} from 'node:fs';import {test} from 'node:test';import assert from 'node:assert/strict';import {pathToFileURL} from 'node:url';const root=new URL('../',import.meta.url).pathname.replace(/\/$/,'');const {inflateCatalog,makeSearch,acwingNumber}=await import(pathToFileURL(root+'/lib/catalog.mjs'));const asset=p=>readFileSync(root+'/public-bank/'+p);const full=[...JSON.parse(readFileSync(root+'/app/seeds.json')),...(await inflateCatalog(JSON.parse(asset('index.json')),async p=>asset(p))).items];const p=readFileSync(root+'/app/portal.mjs','utf8'),u=readFileSync(root+'/app/ui.mjs','utf8');const cut=(s,a,b)=>s.slice(s.indexOf(a),s.indexOf(b,s.indexOf(a)+1));const next=cut(u,'function problemPageNumbers(current,total){','\nlet statusLine=');
const originalPredicate=`  const list=taskSearch.browse(filter.q).filter(x=>(filter.zone==null||inSection(x,filter.zone))&&
    (taskFilter==='all'||taskFilter==='done'&&finished(x.id)||taskFilter==='draft'&&progressKeys.has('draft.'+x.id)||taskFilter==='todo'&&!finished(x.id))&&
    (page!=='saved'||progressKeys.has('fav.'+x.id))&&(!filter.oj||filter.oj===x.oj)&&(!filter.tag||x.tags.includes(filter.tag))&&(!filter.difficulty||filter.difficulty===bankDifficultyKey(x.oj,bankLevel(x))))
`;
const orig=next.replace(cut(next,'  const source=taskSearch.browse(filter.q)','  const incomplete='),originalPredicate);
assert.notEqual(orig,next);
const createModels=items=>[orig,next].map(src=>Function('taskSearch','acwingNumber',`let filter,page,taskFilter,localPage,me=null,orbitHostedFrontDoor=true,publicCatalogStatus='ready';const progressKeys=new Set(['fav.P1177','done.P1001','draft.P1177']),finished=id=>progressKeys.has('done.'+id),local=key=>progressKeys.has(key);const total={textContent:''},content={innerHTML:''},$=s=>({'#total':total,'#rows':content})[s]||null;const h=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),icon=(a,t)=>'<button data-a="'+a+'">'+t+'</button>',ext=(_,t)=>t,btn=icon,blank=(_k,t,d,a)=>t+d+a,ico=t=>'<svg>'+t+'</svg>',platName={orbit:'Orbit',lg:'洛谷',cf:'Codeforces',at:'AtCoder',ybt:'一本通',acw:'AcWing'},sourceType=x=>x.detail?'有题面':'原站查看',staticGuestDirectoryIncomplete=()=>false,partialPublicBank=()=>false,luoguDifficultyTone=()=> 'slate';${cut(p,'const scheme=[','// Count public homepage')}${cut(u,'const bankLevel=','const bankDifficultyOrder=')}${cut(u,'const problemChip=','function problemPageNumbers')}${src}
return (f,tf,pg,pgNum,config={})=>{filter=f;taskFilter=tf;page=pg;localPage=pgNum;me=config.member?{}:null;orbitHostedFrontDoor=config.hosted!==false;rows();return [total.textContent,content.innerHTML,localPage]}
`)(makeSearch(items),acwingNumber));const samples=[['blank1',{},1],['blankLast',{},1679],['P1177',{q:'P1177'},1],['ACW1',{q:'ACW1'},1],['keyword',{q:'排序'},1],['common',{q:'math'},10],['combo',{oj:'lg',tag:'数学',zone:5,difficulty:'lg:普及-'},1],['comboNext',{oj:'lg',tag:'数学',zone:5,difficulty:'lg:普及-'},2],['progress',{oj:'lg'},1,'todo'],['saved',{},1,'all','saved']];
const defaults={q:'',zone:'',oj:'',tag:'',difficulty:'',hide:false};
function verify(models,selection={},n=1,tf='all',pg='bank',config={}){
 const args=[{...defaults,...selection},tf,pg,n,config];
 const [old,next]=models.map(run=>run(...args));
 assert.deepEqual(next,old);return next;
}
test('complete rows HTML/count/pagination exactly match original ordinary filtering',()=>{
 assert.equal(full.length,41972);const models=createModels(full);
 for(const [name,over,n,tf='all',pg='bank'] of samples)verify(models,over,n,tf,pg);
 for(const n of [1,25,1679,1680])verify(models,{},n);
 for(const q of ['CF4A','ARC059C','1001','数学','不存在-xyz','https://www.luogu.com.cn/problem/P1177','ACW1'])verify(models,{q});
 for(const zone of [null,'',0,1,2,3,4,5,6,7,99])verify(models,{zone,oj:'lg',tag:'数学',difficulty:'lg:普及-'});
 for(const tf of ['all','todo','done','draft'])for(const pg of ['bank','saved'])for(const config of [{},{member:true},{hosted:false}])verify(models,{oj:'lg',hide:true},2,tf,pg,config);
});
test('data replacement, tags, levels, add/delete layers and seed slices never retain stale results',()=>{
 const seed=full.slice(0,8),items=seed.map(x=>({...x,tags:[...x.tags]}));
 const newEntry={id:'P987654321',oj:'lg',title:'合成排序练习',tags:['数学','排序','排序'],level:'普及-'};
 const model=createModels([newEntry,...items]);verify(model,{zone:0,oj:'lg',tag:'排序'});verify(model,{difficulty:'lg:普及-'});
 newEntry.tags.splice(0,3,'数学');newEntry.level='入门';verify(model,{zone:0,oj:'lg',tag:'排序'});verify(model,{difficulty:'lg:普及-'});
 verify(createModels([newEntry,...items].reverse()),{zone:5});verify(createModels(items),{oj:'lg'});verify(createModels(seed),{});verify(createModels(full),{});
});
