const el = id => document.getElementById(id);
const title = el('title'), subtitle = el('subtitle'), notice = el('notice');
const openPreview = el('open-preview'), phase = el('phase');
const enrollment = el('enrollment'), reviewRefresh=el('review-refresh'), reviewList=el('review-list'), reviewStatus=el('review-status');
let reviewGeneration=0, reviewBusy=false;
const inviteJoin=el('invite-join');
const signin = el('signin'), retry = el('retry'), signout = el('signout');
const roles = new Map([['owner','站长'],['admin','管理员'],['member','普通成员']]);
const messages = new Map([
  ['invite_invalid','邀请码无效、已过期、名额已用完，或此账号不能通过邀请码加入。请核对后重试；也可选择申请加入。'],
  ['invite_format','邀请码格式不正确，请输入 8–64 个字符。'],
  ['invite_rate','邀请码尝试次数过多，请 15 分钟后再试。'],
  ['invite_unavailable','邀请码服务暂不可用，请稍后重试或申请加入。'],
  ['access_disabled','此账号的登录访问已暂时关闭，请联系站长。'],
  ['awaiting_review','已提交账号申请。站长通过后，再用同一 GitHub 账号登录。'],
  ['enrollment_closed','目前无法接受新的申请，请联系站长。'],
  ['not_invited','这个 GitHub 账号不在试用名单中。请换受邀账号，或联系站长。'],
  ['expired','这次登录已过期或已使用。请重新点「继续使用 GitHub」。'],
  ['provider','GitHub 没完成授权。可返回重试。'],
  ['service','登录服务暂不可用，请稍后重试。正式站的旧入口仍可用。'],
  ['denied','你取消了 GitHub 授权。需要时可以再试。'],
]);
const error = new URLSearchParams(location.search).get('login_error');
if (location.search || location.hash) history.replaceState(null, '', location.pathname);
function status(message, kind = 'info') {
  notice.textContent = message;
  notice.dataset.kind = kind;
  notice.hidden = !message;
}
function renderGuest() {
  title.textContent = '用 GitHub 登录';
  subtitle.textContent = '只用 GitHub 确认身份。无需加入 GitHub 组织，也不用手动创建 Token。';
  signin.hidden = false;
  if(inviteJoin)inviteJoin.hidden=true;
  signout.hidden = true;
  openPreview.hidden = true;
  setEnrollmentVisibility(false);
}
async function loadSession(initial = false) {
  retry.hidden = true;
  // The GitHub action remains usable even on a slow first session check.
  status('正在检查登录状态…');
  try {
    const response = await fetch('/api/me', {credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'},signal:AbortSignal.timeout(10000)});
    if (response.status === 401 || response.status === 403) {
      renderGuest();
      if(response.status===401){
        const info=await response.json().catch(()=>({}));
        if(info?.enrollmentOpen===true){
          if(phase)phase.textContent='GitHub 直接登录 · 新版';
          subtitle.textContent=info.invitesOpen===true?'使用 GitHub 确认身份，不用 Token。新人可申请加入，或使用邀请码直接注册。':'使用 GitHub 确认身份，不用 Token。第一次登录会向站长提交加入申请。';
          if(inviteJoin)inviteJoin.hidden=info.invitesOpen!==true;
        }
      }
      const reason = initial ? messages.get(error) : null;
      status(reason || (response.status === 403 ? '当前账号不在试用名单中。' : ''), 'error');
      return;
    }
    if (!response.ok) throw new Error('Unavailable');
    const data = await response.json();
    const profile = data.user ?? data;
    const role = roles.get(profile.role);
    if (!role) throw new Error('Unknown role');
    const login = typeof profile.login === 'string' && /^[a-z\d][a-z\d-]{0,38}$/i.test(profile.login) ? profile.login : '';
    signin.hidden = true;
    if(inviteJoin){inviteJoin.hidden=true;const input=el('invite-code');if(input)input.value='';}
    title.textContent = '登录成功';
    subtitle.textContent = login ? '@' + login + ' · ' + role : role;
    signout.hidden = false;
    setEnrollmentVisibility(data.enrollmentAdmin===true&&profile.role==='owner');
    openPreview.hidden = data.readPreview !== true;
    openPreview.href = data.cleanData===true ? '/app' : '/preview';
    openPreview.textContent = data.cleanData===true ? '进入 Orbit OJ' : '进入联调站';
    if(phase) phase.textContent = data.cleanData===true ? 'GitHub 直接登录 · 新版' : 'GitHub 直接登录 · 联调';
    status(data.cleanData===true ? '新版会话已建立。' : '试用会话已建立。');
  } catch {
    renderGuest();
    retry.hidden = false;
    status('暂时无法检查登录状态。可重试连接，或返回正式站。','error');
  }
}
retry.addEventListener('click', () => void loadSession());
signout.addEventListener('click', async () => {
  signout.disabled = true;
  try {
    const response = await fetch('/auth/logout',{method:'POST',credentials:'same-origin',cache:'no-store'});
    if (!response.ok) throw new Error('Unavailable');
    renderGuest();
    status('已退出此设备的登录。');
    void loadSession();
  } catch {
    status('未能确认退出，请重试。','error');
  } finally {
    signout.disabled = false;
  }
});
void loadSession(true);
if(!error)void import('/network-mode.mjs').then(m=>m.offerOrbitNetworkMode({canPrompt:()=>!signin.hidden})).catch(()=>{});

function setEnrollmentVisibility(visible) {
  if(!enrollment)return;
  enrollment.hidden=!visible;
  if(!visible){reviewGeneration++;reviewBusy=false;reviewRefresh.disabled=false;reviewList.replaceChildren();reviewStatus.textContent='';}
}
const reviewLabels=new Map([['pending','待审核'],['approved','已通过'],['rejected','已驳回'],['revoked','已撤销']]);
const actionLabels=new Map([['approve','批准加入'],['reject','驳回'],['revoke','撤销成员资格']]);
async function enrollmentRequest(body) {
  const r=await fetch('/api/oj/enrollment',{credentials:'same-origin',cache:'no-store',redirect:'error',
    method:body?'POST':'GET',headers:{Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},
    ...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000)});
  if(!r.ok){const e=new Error('Enrollment');e.status=r.status;throw e;}
  return r.json();
}
async function renderEnrollmentList(run,status='') {
  const data=await enrollmentRequest();
  if(run!==reviewGeneration||enrollment.hidden)return;
  if(!Array.isArray(data?.items))throw Error('Enrollment format');
  const fragment=document.createDocumentFragment();
  for(const item of data.items) {
    if(typeof item?.id!=='string'||!/^\d{1,16}$/.test(item.id)||typeof item.login!=='string'||!/^[a-z0-9][a-z0-9-]{0,38}$/i.test(item.login)||!reviewLabels.has(item.state))continue;
    const li=document.createElement('li'), label=document.createElement('span');
    label.textContent='@'+item.login+' · '+reviewLabels.get(item.state);
    li.append(label);
    for(const action of item.state==='pending'?['approve','reject']:item.state==='approved'?['revoke']:[]){
      const button=document.createElement('button');button.type='button';button.className='plain';button.textContent=actionLabels.get(action);
      button.addEventListener('click',()=>void checkEnrollmentAction(item,action));li.append(button);
    }
    fragment.append(li);
  }
  reviewList.replaceChildren(fragment);
  reviewStatus.textContent=status||(!reviewList.children.length?'暂无成员申请。':'');
}
async function checkEnrollmentAction(item,action) {
  if(enrollment.hidden||reviewBusy)return;
  if(item&&!confirm(actionLabels.get(action)+' @'+item.login+'？'))return;
  reviewBusy=true;reviewRefresh.disabled=true;const run=++reviewGeneration;
  reviewStatus.textContent='正在读取…';
  try{
    if(item)await enrollmentRequest({id:item.id,action});
    await renderEnrollmentList(run,item?'已保存决定。':'');
  }catch(e){
    if(run===reviewGeneration){
      if(e.status===401||e.status===403){setEnrollmentVisibility(false);status('当前账号无权审核成员。','error');}
      else reviewStatus.textContent=e.status===409?'申请状态已变化，请刷新后查看。':'暂时无法确认，请刷新核对。';
    }
  }finally{if(run===reviewGeneration){reviewBusy=false;reviewRefresh.disabled=false;}}
}
reviewRefresh?.addEventListener('click',()=>void checkEnrollmentAction(null,null));
