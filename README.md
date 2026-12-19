# Orbit OJ

小组算法训练工作台 · 0.5.0

**[下载单文件网页](https://raw.githubusercontent.com/Orbit-Oj/Website/main/index.html)**　·　[版本中心](https://github.com/Orbit-Oj/Releases/releases)　·　[自动测试](https://github.com/Orbit-Oj/Website/actions)

下载 index.html 后用现代浏览器打开即可练习。要在线使用本地 IDE，请按 [GitHub Pages 发布说明](.github/PAGES.md) 通过 GitHub Actions 发布，源码分支不包含大体积编译器文件。程序首次在线打开后可缓存网页外壳，仅在对应的 GitHub Pages 地址启用离线缓存。

## 可以使用的功能

- 主页显示今日一题、草稿、进度、8 个算法分区和原站账号。手机点击左上方菜单，电脑可使用 Ctrl + K 快速搜索。
- 在主页申请绑定 Codeforces、AtCoder、洛谷或信息学奥赛一本通主站。一本通填写数字 UID，可带 `Uid` 前缀。管理员对照校验串或当面核对后批准。普通管理员不能自审。仅由站长自己确认站长账号。撤销绑定保留原始记录。
- 训练题单支持新建、修改、排序与计时练习。个人题单和计时数据留在当前浏览器。站长与管理员可发布公开题练习赛。小组排名只统计比赛时段内绑定账号的原站查询 AC，资料对组内公开，不适合保密赛。
- 讨论区支持按题目关联发帖、搜索、回复、管理员锁帖。个人中心可设置本机昵称、主题、标签、字号和缩进。备份导出只含草稿、收藏与自记状态。
- 8 道自编题含完整题面、样例和题解。按题号、难度、标签过滤，支持本地 JSON 题包、收藏、标记、C++17 草稿和导入导出。
- 小组成员开放注册，通过本人 GitHub 账号接收组织邀请，以数字 ID 匹配成员名单。题库、训练记录和站内信各自存放于独立私库。
- 通过 GitHub Issues 请求私库工作流验证发起人，成员可追加代码，管理员和站长可导入、校正并留存修订历史。归档和原站评测独立，当前使用原站提交。
- 支持 CF 与 AtCoder Problems 公开成绩的分批查询。洛谷和一本通只由管理员手动导入有权共享的记录文件，不自动同步。一本通只作为记录来源之一，本站不代交，也不收集原站密码、Cookie 或源码。
- 信箱使用 Web Crypto。每条消息以随机 AES-GCM 密钥加密，并为每位会话成员分别封装密钥。私钥由个人口令加密后保存在本机，请另存备份。元数据对可读私信库的成员可见。
- 启动后联网检查公开的版本清单。下载后可本机核对 SHA-256。请只使用可信发布者提供的程序。

## 按原站编号找题

登录后，题库会读取 [Database 的当前清单](https://github.com/Orbit-Oj/Database/blob/main/index.json) 和经过校验的索引分片。访客自动加载公开元数据快照（四站题号、标题、标签、难度及原题链接），不需要 GitHub Token。自编题、明确许可的 CCF 原卷与访客本机导入题面可直接阅读。未获公开转载许可的题面仍由原站提供。在搜索框、Ctrl + K、题单和比赛选题时可以输入以下任一种格式。

| 平台 | 输入示例 |
|---|---|
| 洛谷 | P10086、洛谷 P10086、LG-P10086、B2001 |
| Codeforces | CF4A、cf 4 a、4A、codeforces#P4A |
| AtCoder | ABC350F、AT_abc350_f、ABC001A、abc001_1 |

也可以直接粘贴原题网址。精确题号优先，同名题不合并。AtCoder 复用题按任务 ID 归档，估分来自 AtCoder Problems。仅有索引的题显示原站查看。部分 CCF 试题可读取和保存原卷，页码跳转取决于 PDF 阅读器。管理员可在私库配置允许共享的批量题包，说明见 [题库文档](https://github.com/Orbit-Oj/Database#readme)。

题库 → 导入题包，选择本机 JSON、JSONL、NDJSON 或对应的 .gz 文件。洛谷原始导出无需解压。对于有使用权限的内容，也可选择直接从洛谷下载，网络不通时改用文件导入。私库索引仅保留在当前登录会话。自己导入的正文和样例存储在当前浏览器的 IndexedDB，按访客或成员编号区分，不会上传。请在个人设备使用，清除站点数据会删除本机题包，进度备份不含题包。题面由内置 Markdown 渲染器排版，支持列表、引用、表格、代码和数学公式；样例保留原始空白。原始 HTML 仅按文本显示。

## 运行 C++17 样例与自定义输入

进入题目后默认只显示题面，点击右侧「打开 IDE」，电脑端会在左侧保留题目、右侧展开代码编辑器；手机端可在题面与 IDE 间切换。在编辑器下使用「本地测试」。可依次运行当前已载入的公开样例并比较标准输出，也可输入自己的测试数据。面板显示编译诊断、程序输出和首处差异，并提供停止按钮。结果仅用于自测，不代表原站判题，不会归档或提交代码。

编译和运行在本机浏览器的 WebAssembly Worker 中完成。运行按钮不会联网发送代码或输入。首次需从网站同一地址加载编译器静态文件；内存较小的手机可能需要较长的加载时间。支持常用 C++17 标准库，包含常见的 `<bits/stdc++.h>` 兼容头，但不等同于原站 Linux/GCC 环境。

部署前用 Python 3.11 或更新版本运行 `python3 tools/prepare-ide-runtime.py` 下载并校验固定版本的编译器资源，再将 `ide-runner.js`、`vendor/oj-cpp/` 和 `index.html` 一起放在同一个静态站点。已经包含编译器文件的离线预览包解压后，可在该目录用 Python 启动只对本机开放的静态服务器：

```sh
python -m http.server 8765 --bind 127.0.0.1
```

浏览器打开 `http://127.0.0.1:8765/`。如果双击 HTML 以 `file://` 打开，原编辑器仍可使用，但浏览器不会加载本地运行器。不要在下载包中放入成员数据、令牌或私钥。

## 成员接入

点击网页的「登录 / 注册」→「注册新账号」。通过预填的公开 GitHub Issue 申请注册，不填写密码、Token 或 OJ 账号凭证。机器人按 Issue 的真实 GitHub 发起人发送组织邀请；接受邀请后，后台默认登记为普通成员。看到注册完成回执后，在网页提供的链接创建本人限时细粒度 Token，Resource owner 选择 Orbit-Oj，Repos 选择 Users、Database、Submissions、Mail（暂未获信箱读取权限时只选前三个），Contents 只读、Issues 读写，不添加组织权限。Token 名称 Orbit-OJ，期限 90 天以内；组织审批规则仍生效，符合规则时由机器人审批。

登录默认勾选「记住此设备」，可取消。启用时只在当前浏览器加密保存令牌和不可导出设备密钥；刷新时本地恢复令牌并重新核验 GitHub 身份，无需输入口令。同源脚本仍可使用设备密钥，请勿在公共设备开启。旧口令方案需解锁一次迁移，也可重新贴 Token。令牌仅直接请求 GitHub API，不写入仓库、日志、草稿或备份。首次解锁信箱时默认加密保存本机信箱密钥，之后随自动登录恢复，不保存信箱口令。主动退出或「忘记此设备」会清掉两份本机缓存，不会撤销 GitHub 令牌，也不会删除用于迁移的加密信箱备份。锁定信箱仅清除信箱解锁缓存。共享设备请取消勾选，不要共享令牌。开放注册意味着任何符合 GitHub 邀请条件的注册者都可读取成员共享的记录、源码与资料。共享信箱库由团队授予读取权限，消息正文加密，但会话信息、时间、已读状态等元数据对可读该库的用户可见。

服主在个人中心 → 成员管理中任免管理员。通过本人 GitHub 账号提交角色变更申请，Actions 校验服主的不可变数字 ID 与组织所有者身份后同步成员清单。站内管理员没有 GitHub 组织所有者或仓库写权限。注册与角色变更的申请及回执是公开记录，不得填写私密信息。

成员以 Read 身份创建私库请求。工作流有排队时间。只有页面确认入库才算完成。移除成员应先撤销 GitHub 访问权限；开放注册模式需另行维护封禁名单才能永久拒绝重新注册。

### 服主：部署注册自动化

- 注册应用 [Orbit-OJ Registration](https://github.com/organizations/Orbit-Oj/settings/apps/orbit-oj-registration) 只安装于 Users、Mail、Submissions，使用 Members 组织级读写和 `members.json` 单文件读写权限。
- 组织基础仓库权限设为 None；团队 [orbit-members](https://github.com/orgs/Orbit-Oj/teams/orbit-members/repositories) 授予 Users、Database、Submissions 的 Read。Mail 不默认开放；需经隐私政策确认后单独授权。不要设置为 Write、Triage 或 Admin。
- GitHub App 的 Workload federation 策略信任 `Orbit-Oj/Website` 的 `.github/workflows/registration.yml`，`main` 分支，事件仅 `issues`、`schedule`、`workflow_dispatch`。使用 OIDC 获取短期安装令牌，不需要私钥 Secret。该功能当前为 GitHub 公测。
- 在 Website 的 Actions variables 配置 `ORBIT_REGISTRATION_CONFIGURED=true`。在 [注册工作流](https://github.com/Orbit-Oj/Website/actions/workflows/registration.yml) 运行 `check_only=true`，确认三个成员清单和团队权限可读，再设置 `ORBIT_OPEN_REGISTRATION=true`。设置为非 true 可暂停邀请。每 15 分钟检查接受邀请的注册人；操作系统或 GitHub 延迟不保证精确时间。

## 本地开发

使用 Node.js 22 或更新版本，无生产依赖。修改 app 或 lib 后运行以下命令重建单文件网页和测试。

```sh
node build.mjs
node --test tests/*.test.mjs
# 可选，在本地已有小组私库时验证所有原题号、网址与别名
node tests/verify-local.mjs ../Database
```

可选的浏览器用例位于 tests/browser.cjs，使用 Playwright Core 与 Chrome，模拟 GitHub API，不需要真实账号。社区与账号审核命令由 Submissions 私库的 lib/core.mjs 处理，修改协议时需同步部署。Mail 仓库仅处理信箱命令。

设置环境变量 `ORBIT_BANK` 和 `ORBIT_PACK` 可指定私库检出目录和本机洛谷导出文件，运行浏览器整包检查。默认用例仅使用测试数据。\n\n题包最小示例

```json
{"items":[{"id":"EX1","title":"求和","oj":"orbit","level":"入门","tags":["模拟"],"detail":{"body":"求两个整数的和。","input":"a b","output":"a+b","sample":"1 2","answer":"3"},"solution":"直接相加。"}]}
```

只分发允许转载的内容。公开源仓库不包含成员信息或受限题目。


## 本机提交助手（桌面 Chromium）

从 Website 仓库下载 extension 目录，在 chrome://extensions/ 开启开发者模式并加载已解压扩展。先在原站登录本人账号并完成 Orbit 绑定审核。网页中点击“提交评测”后助手使用当前原站会话、核对题号和账号，确认一次后发送。原站登录、验证码、权限和限流仍由原站处理。助手不保存密码或 Cookie，不发送到 GitHub Actions。提交结果以原站为准，归档代码仍是独立动作。安卓 Chrome 暂不支持此扩展。一本通登录后的表单尚需实测。

## 桌面与安卓封装

EXE 与 APK 目前未发布。之后的客户端封装须使用独立、持久的应用存储保存加密数据，禁止明文存放或同步至云；复用同一浏览器代码时保留本机自动恢复、退出清除和不写入备份的行为。安装包发布前分别验证应用重启、退出以及清除应用数据。

题面 Markdown 使用固定版本 markdown-it 15.1.1（随单文件构建离线加载），上游与依赖许可见 vendor/markdown-it-LICENSE.txt。

### 公开题库与 Token 审批

`python3 tools/public-catalog.py /path/to/Database public-bank` 从校验过的私库快照生成最小公开元数据，供 Pages 发布。此命令仅在维护者环境运行；公开站点绝不读取私库凭证，也不复制未获公开转载许可的第三方全文。18 道 CCF 2025 题对应五份原卷按 CC BY-NC 4.0 原样发布。每次更新题库后重新生成并提交 `public-bank`。CI 校验字段、分片哈希和完整性。

注册 App 可选获得 Personal access token requests: write 组织权限。保持组织的逐请求审批策略开启。设置 `ORBIT_PAT_APPROVAL_CONFIGURED=true` 后先使用 check_only 验证读取权限；成功后设置 `ORBIT_PAT_AUTO_APPROVAL=true`。仅自动批准名为 Orbit-OJ、登记且当前 active 的普通组织成员、团队普通成员、期限 ≤90 天、指定 Users/Database/Submissions（共享 Mail 启用时可加 Mail）的 Contents read、Issues write、Metadata read 请求。其他请求保留人工审核。`ORBIT_SHARED_MAIL=true` 仅在团队 Mail Read 权限确认后启用。审批不读取 Token 值。
