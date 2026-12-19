# Orbit OJ

小组算法训练工作台 · 0.3.0

**[下载单文件网页](https://raw.githubusercontent.com/Orbit-Oj/Website/main/index.html)**　·　[版本中心](https://github.com/Orbit-Oj/Releases/releases)　·　[自动测试](https://github.com/Orbit-Oj/Website/actions)

下载 index.html 后用现代浏览器打开即可练习。启用 GitHub Pages 时，发布来源选 main 的根目录。程序首次在线打开后可缓存网页外壳，仅在对应的 GitHub Pages 地址启用离线缓存。

## 可以使用的功能

- 主页显示今日一题、草稿、进度、8 个算法分区和原站账号。手机点击左上方菜单，电脑可使用 Ctrl + K 快速搜索。
- 在主页申请绑定 Codeforces、AtCoder 或洛谷。管理员对照校验串或当面核对后批准。普通管理员不能自审。仅由站长自己确认站长账号。撤销绑定保留原始记录。
- 训练题单支持新建、修改、排序与计时练习。个人题单和计时数据留在当前浏览器。站长与管理员可发布公开题练习赛。小组排名只统计比赛时段内绑定账号的原站查询 AC，资料对组内公开，不适合保密赛。
- 讨论区支持按题目关联发帖、搜索、回复、管理员锁帖。个人中心可设置本机昵称、主题、标签、字号和缩进。备份导出只含草稿、收藏与自记状态。
- 8 道自编题含完整题面、样例和题解。按题号、难度、标签过滤，支持本地 JSON 题包、收藏、标记、C++17 草稿和导入导出。
- 小组成员用个人 GitHub 账号受限授权，按数字 ID 匹配邀请名单。题库、训练记录和站内信各自存放于独立私库。
- 通过 GitHub Issues 请求私库工作流验证发起人，成员可追加代码，管理员和站长可导入、校正并留存修订历史。归档和原站评测独立，当前使用原站提交。
- 支持 CF 与 AtCoder Problems 公开成绩的分批查询、洛谷授权数据文件导入。不会获取原站密码或自动复制受限代码。
- 信箱使用 Web Crypto。每条消息以随机 AES-GCM 密钥加密，并为每位会话成员分别封装密钥。私钥由个人口令加密后保存在本机，请另存备份。元数据对可读私信库的成员可见。
- 启动后联网检查公开的版本清单。下载后可本机核对 SHA-256。请只使用可信发布者提供的程序。

## 按原站编号找题

登录后，题库会读取 [Database 的当前清单](https://github.com/Orbit-Oj/Database/blob/main/index.json) 和经过校验的索引分片。未登录时可使用 8 道自编题和访客本机题包。在搜索框、Ctrl + K、题单和比赛选题时可以输入以下任一种格式。

| 平台 | 输入示例 |
|---|---|
| 洛谷 | P10086、洛谷 P10086、LG-P10086、B2001 |
| Codeforces | CF4A、cf 4 a、4A、codeforces#P4A |
| AtCoder | ABC350F、AT_abc350_f、ABC001A、abc001_1 |

也可以直接粘贴原题网址。精确题号优先，同名题不合并。AtCoder 复用题按任务 ID 归档，估分来自 AtCoder Problems。仅有索引的题显示原站查看。部分 CCF 试题可读取和保存原卷，页码跳转取决于 PDF 阅读器。管理员可在私库配置允许共享的批量题包，说明见 [题库文档](https://github.com/Orbit-Oj/Database#readme)。

题库 → 导入题包，选择本机 JSON、JSONL、NDJSON 或对应的 .gz 文件。洛谷原始导出无需解压。对于有使用权限的内容，也可选择直接从洛谷下载，网络不通时改用文件导入。私库索引仅保留在当前登录会话。自己导入的正文和样例存储在当前浏览器的 IndexedDB，按访客或成员编号区分，不会上传。请在个人设备使用，清除站点数据会删除本机题包，进度备份不含题包。题面按原文显示，公式保留源文本。

## 成员接入

需被授予 Users、Database、Submissions、Mail 四个私库的只读访问并登记成员。使用本人限时细粒度令牌，仅选择这些库，Contents 只读、Issues 读写。只在已核对来源的页面输入。令牌仅存在本次页面内存中，直接请求 GitHub API，不写入仓库、日志、草稿或备份。不要共享令牌。组织策略可能需要审批。

成员以 Read 身份创建请求。Issues、提交源码和请求历史都可被获邀读者看到，敏感内容请勿归档。工作流有排队时间。只有页面确认入库才算完成。移除成员应先撤销 GitHub 访问权限。私人设备也应注意保护草稿与密钥备份。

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
