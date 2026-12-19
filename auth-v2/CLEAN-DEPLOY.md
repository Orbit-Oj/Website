# 新版 OAuth：空库起步和退回方案
- 在合并分支验证完两个构建后再发布。旧站的 GitHub Pages、细粒度 Token 入口、仓库数据与邮件密钥都不改动，不把测试记录或旧信件复制到新版。
- OAuth 接受 GitHub 返回的数字 ID、PKCE 和会话。访客不能读取私库。GitHub App 继续只读旧 Users（核实已有站长/管理员）和题库；新版写入只走 D1，不向 GitHub 组织、私库分支或原 OJ 写入。成员自行申请，站长核对后才能开通。站长角色只能从已有经核实的站长继承。
- 内测时在原独立 OAuth 项目应用共享会话及限流迁移（已有不重建）和新建的空库迁移。确认 `ORBIT_GATEWAY=read-only-v1`、`ORBIT_PREVIEW_ASSET=enabled`、`ORBIT_SUBMISSIONS_WRITE=enabled`。设置 `ORBIT_PREVIEW_STORAGE=d1-durable`；`ORBIT_OAUTH_ENROLLMENT=owner-review-v1` 要在测试无会话、普通成员、站长审核及撤权之后打开。Mail 仍需 `ORBIT_MAIL_PREVIEW=enabled` 和单独明确的 `ORBIT_PREVIEW_MAIL_IDS`。
- 新工作区位于同源 `/app`，邮件和工作区本机数据与旧版及联调数据各自分开。上线前应在真实设备确认普通成员、站长和两个经批准的信箱账号的操作。不要把本地模拟测试称为线上验收。
- 每次发布都保留可回退的旧部署。回退只撤销新流量，不删除任何新旧表或记录。

正式 GitHub Pages 入口仍保留公开题库。正式网页点「登录 / 注册」时，优先显示新版 GitHub 登录，用原来的加密保存凭据或旧记录时选择「旧版 Token 登录」。这个入口切换不改变任何旧权限或数据；离线包不受影响。
