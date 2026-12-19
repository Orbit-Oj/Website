# Orbit OJ 新版登录（独立试用）
从测试页点“继续使用 GitHub”，确认公开身份授权后回到同一个站点。试用账号按 GitHub 数字 ID 维护；不需要组织邀请、注册 Issue 或个人访问令牌。旧 GitHub Pages 正式站不受影响。
## 部署边界
- 单独的 Cloudflare Pages 项目和 D1，先不连接正式仓库和题库、提交、信箱。不要用正式数据库或复用已有的高权限 GitHub App。
- GitHub 创建独立 OAuth App，回调只允许 `https://<试用域名>/auth/callback`，不启用通配符或设备流。授权不请求额外范围；如意外授予范围则拒绝建立会话。
- Pages 绑定 `DB`，在**独立测试库**执行 `migrations/0001_auth.sql`。设置文本 `APP_ORIGIN`（含 HTTPS，无尾斜杠）、`GITHUB_CLIENT_ID`，将 `GITHUB_CLIENT_SECRET` 保存为 Cloudflare 的加密 Secret，不要提交到 Git 或写进静态包。Pages 高级模式提供 `ASSETS` 绑定。
- 执行 `node auth-v2/build.mjs`。只上传 `auth-v2/dist/` 里的四个产物（Pages 支持包含 `_worker.js` 的直接上传）；不要上传源码目录、SQL、配置或任何本机环境文件。正式发布工作流不发布该目录。
- 没有任何账号默认被加入名单。只为确认要参加试用的账号加入已核验的 GitHub **数字 ID**，首批统一用 `member`，例如：
  ```sql
  INSERT INTO orbit_v2_members(github_id,role,active) VALUES(<已核验数字ID>,'member',1);
  ```
  暂停或撤销访问时将对应 `active` 改为 `0`；现有会话同步失效。
## 验证
- Worker 测试与试用页浏览器测试都使用合成账号，不需要真实 Secret。运行 `cd auth-v2 && npm ci && npm test`，然后用 `CHROME=/path/to/chrome npm run test:browser` 验证页面。
- 用受邀 GitHub 账号检查授权、页面刷新、退出；用未受邀账号确认无法登录。核对浏览器不接收 GitHub OAuth access token。
- 如果试用域名需要从国内网络打开，必须在真实目标网络测试，不能用本地 Worker 测试代替。
## 接入正式站之前
本分支只实现新版登录和角色会话，不迁移正式用户、不替换原来的 Token 登录，也不开放通用 GitHub 代理。接入正式站须另行设计服务端的成员数据同步和逐条授权的题库、评测记录与信箱接口；不得将部署用私库凭据发给浏览器。确认普通成员与站长路径、试用退出和回滚后，再讨论切换。
