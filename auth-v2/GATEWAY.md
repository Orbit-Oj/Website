# Orbit OJ 同源只读联调

`ORBIT_GATEWAY=read-only-v1` 为显式开关；不设置时，旧站和独立试用登录行为不变。此切片没有正式部署步骤，也没有修改数据能力。请先使用隔离环境验证普通成员与站长，再决定是否切换。

## 单独的只读 GitHub App

1. 由组织拥有者授权并安装一个**新** GitHub App。仅选择 `Orbit-Oj/Users`、`Orbit-Oj/Database`、`Orbit-Oj/Submissions` 三个私有库，仓库权限仅 `Contents: Read-only`（GitHub 强制的 `Metadata: Read-only` 可保留）。不要启用 Issues、组织成员、令牌审批权限，也不要复用写入机器人。不开 webhook，不允许组织外安装。不需要安装到用户自己的 GitHub 账号；登录用现有无额外 scope 的 OAuth App。
2. 在联调 Pages 项目设置 `ORBIT_READ_APP_CLIENT_ID`、`ORBIT_READ_INSTALLATION_ID`。将新的 App 私钥以 PKCS#8 PEM（`BEGIN PRIVATE KEY`）保存为加密的 `ORBIT_READ_APP_PKCS8`；如 GitHub 下载的私钥是 `BEGIN RSA PRIVATE KEY`，在可信本机离线转换：`openssl pkcs8 -topk8 -nocrypt -in input.pem -out pkcs8.pem`。不提交私钥、不随静态包发布、不发到聊天；限制私钥文件访问权限，部署后按需清理本机副本。
3. 需要已有活跃 D1 名单与 `Users/members.json` 两边均匹配 GitHub 数字 ID；采用两边较低角色。任何一侧不能暗中给账号升级角色。授权失败、名册不可读时关闭受保护读取；限频或服务错误不会回退到公开数据或旧的 PAT。撤销时将 D1 `active` 改为 0 并同步移除 canonical 名册；这会清除现有会话。

实现使用 [GitHub App JWT](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-json-web-token-jwt-for-a-github-app) 和 [安装访问令牌](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/authenticating-as-a-github-app)。后端把安装短令牌限定为三库的只读 Contents，校验返回的权限和库，不持久化或发送给浏览器。PKCS#8 私钥有效范围仍由 GitHub App 的安装权限决定，故必须使用专用最小权限安装，而非只依赖代码限制。

## 只读契约

- `GET /api/me` 本次会话的公开 GitHub 登录名、实际角色；`POST /auth/logout` 从同源退出。
- `GET /api/oj/profile` 本人成员资料、已确认绑定，和两边名单交集中成员的基本名册，不返回其他人的 OJ 绑定。
- `GET /api/oj/catalog` 从固定的 `Database/index.json` 读取题库元数据；`GET /api/oj/catalog-file/<path>` 仅允许题库索引分片、题面压缩包和规定位置的 PDF，不允许浏览私库。
- `GET /api/oj/records` 仅返回本人绑定的原站记录、明确共享的组内归档元数据、组赛和讨论组内容。普通成员只见自己的绑定记录；管理员/站长额外见待审批绑定。没有源码、内部归档备注、回执、站内信和其他人的原站历史。
- 写入操作、基于他人提交的排行榜、源码打开、信箱、旧的任意文本题面路径不在此切片。不要把它当正式站的完整替换，或静默接回旧 PAT。

`cd auth-v2 && npm ci && npm test && npm run build`。测试用真实本地 workerd / D1、合成的密钥和 GitHub 响应；未设置、请求或尝试真实组织安装。启用前仍须核对真实私库的数据格式、权限、速率、文件体积和目标网络；6 MiB JSON 上限为联调保护，不保证所有真实状态文件都在此范围内。
