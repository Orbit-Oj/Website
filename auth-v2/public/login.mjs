const el = id => document.getElementById(id);
const title = el('title'), subtitle = el('subtitle'), notice = el('notice');
const openPreview = el('open-preview');
const signin = el('signin'), retry = el('retry'), signout = el('signout');
const roles = new Map([['owner','站长'],['admin','管理员'],['member','普通成员']]);
const messages = new Map([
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
  signout.hidden = true;
  openPreview.hidden = true;
}
async function loadSession(initial = false) {
  retry.hidden = true;
  signin.hidden = true;
  status('正在检查登录状态…');
  try {
    const response = await fetch('/api/me', {credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});
    if (response.status === 401 || response.status === 403) {
      renderGuest();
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
    title.textContent = '登录成功';
    subtitle.textContent = login ? '@' + login + ' · ' + role : role;
    signout.hidden = false;
    openPreview.hidden = data.readPreview !== true;
    status('试用会话已建立。');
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
    status('已退出此设备的试用登录。');
  } catch {
    status('未能确认退出，请重试。','error');
  } finally {
    signout.disabled = false;
  }
});
void loadSession(true);
