import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../app/member-profiles.mjs',import.meta.url),'utf8');

test('member view escapes profile data, marks owner-only inspection, and preselects DM recipient',async()=>{
  const el={innerHTML:''},people=[{id:'42',login:'viewer',role:'owner'},{id:'43',login:'peer',role:'member'}];
  const me=people[0],calls=[];
  const h=s=>String(s??'').replace(/[<>"'&]/g,c=>({'<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;','&':'&amp;'}[c]));
  const ctx=vm.createContext({
    orbitCleanMode:true,me,orbitActiveCaps:{memberProfiles:true},roster:{members:people},session:1,page:'member',
    managedMailAvailable:()=>true,managedMail:{indexPhase:'ready',index:{recipients:[people[1]],threads:[]}},
    refreshManagedMail:async()=>{},composeManagedMail:(thread,id)=>calls.push(['compose',thread,id]),
    go:page=>calls.push(['go',page]),check:(b,m)=>{if(!b)throw Error(m)},toast:()=>{},h,
    label:id=>people.find(m=>m.id===id)?.login||'removed',
    githubAvatarImage:id=>'<img data-avatar="'+h(id)+'">',ico:()=>'',pill:t=>'<span>'+h(t)+'</span>',
    btn:(a,t)=>'<button data-a="'+h(a)+'">'+h(t)+'</button>',stage:(t,d,tools='')=>'<h1>'+h(t)+'</h1>'+tools,
    heading:(t,x='')=>'<h2>'+h(t)+'</h2>'+x,roleName:{member:'成员',owner:'站长'},
    platName:{cf:'Codeforces'},bindingName:x=>x,$:()=>el,
    taskLine:(id,i,sort,done)=>'<div>'+h(id)+'</div>',blank:(i,t)=>t,modal:{open:false}
  });
  vm.runInContext(source,ctx);
  const author=vm.runInContext("discussionAuthor('43')",ctx);
  assert.match(author,/button[^>]*data-a="memberProfile:43"/);
  assert.match(author,/data-avatar="43"/);assert.match(author,/>peer</);
  const render=data=>{
    ctx.data=data;
    vm.runInContext("memberProfileId='43'; memberProfileView={id:'43',phase:'ready',data}; memberProfilePage()",ctx);
    return el.innerHTML;
  };
  const secret='<img src=x onerror=alert(1)>',view=render({member:people[1],bio:secret,favorites:['P1001'],stats:{completed:2,accepted:1,submissions:3,platforms:[{oj:'cf',accepted:1}]},bindings:[{oj:'cf',handle:'peer'}],ownerInspection:true,hiddenFields:['bio','favorites']});
  assert.match(view,/站长管理视图/);assert.match(view,/成员已隐藏/);
  assert.match(view,/&lt;img src=x onerror=alert\(1\)&gt;/);assert.doesNotMatch(view,/<img src=x/);
  assert.match(view,/data-a="memberMessage:43"/);
  const hidden=render({member:people[1]});
  assert.doesNotMatch(hidden,/收藏题目|题目数据|已绑定 OJ|member-bio/);
  await vm.runInContext("messageMember('43')",ctx);
  assert.deepEqual(calls,[['go','mail'],['compose',null,'43']]);
});
