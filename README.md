# Orbit OJ

小组算法训练工作台 · 0.1.0

**[下载单文件网页](https://raw.githubusercontent.com/Orbit-Oj/Website/main/index.html)**　·　[版本中心](https://github.com/Orbit-Oj/Releases/releases)　·　[自动测试](https://github.com/Orbit-Oj/Website/actions)

下载 index.html 后用现代浏览器打开即可练习。启用 GitHub Pages 时，发布来源选 main 的根目录。程序首次在线打开后可缓存网页外壳，仅在对应的 GitHub Pages 地址启用离线缓存。

## 可以使用的功能

- 5 道自编题含完整题面、样例和题解。按题号、难度、标签过滤，支持本地 JSON 题包、收藏、标记、C++17 草稿和导入导出。
- 小组成员用个人 GitHub 账号受限授权，按数字 ID 匹配邀请名单。题库、训练记录和站内信各自存放于独立私库。
- 通过 GitHub Issues 请求私库工作流验证发起人，成员可追加代码，管理员和站长可导入、校正并留存修订历史。归档和原站评测独立，当前使用原站提交。
- 支持 CF 与 AtCoder Problems 公开成绩的分批查询、洛谷授权数据文件导入。不会获取原站密码或自动复制受限代码。
- 信箱使用 Web Crypto。每条消息以随机 AES-GCM 密钥加密，并为每位会话成员分别封装密钥。私钥由个人口令加密后保存在本机，请另存备份。元数据对可读私信库的成员可见。
- 启动后联网检查公开的版本清单。下载后可本机核对 SHA-256。请只使用可信发布者提供的程序。

## 成员接入

需被授予 Users、Database、Submissions、Mail 四个私库的只读访问并登记成员。使用本人限时细粒度令牌，仅选择这些库，Contents 只读、Issues 读写。只在已核对来源的页面输入。令牌仅存在本次页面内存中，直接请求 GitHub API，不写入仓库、日志、草稿或备份。不要共享令牌。组织策略可能需要审批。

成员以 Read 身份创建请求。Issues、提交源码和请求历史都可被获邀读者看到，敏感内容请勿归档。工作流有排队时间。只有页面确认入库才算完成。移除成员应先撤销 GitHub 访问权限。私人设备也应注意保护草稿与密钥备份。

## 本地开发

使用 Node.js 22 或更新版本，无生产依赖。修改 app 或 lib 后运行以下命令重建单文件网页和测试。

```sh
node build.mjs
node --test tests/*.test.mjs
```

可选的浏览器用例位于 tests/browser.cjs，使用 Playwright Core 与 Chrome，模拟 GitHub API，不需要真实账号。私库的 lib/core.mjs、lib/worker.mjs 和 lib/sources.mjs 与本项目同步维护。

题包最小示例

```json
{"items":[{"id":"EX1","title":"求和","oj":"orbit","level":"入门","tags":["模拟"],"detail":{"body":"求两个整数的和。","input":"a b","output":"a+b","sample":"1 2","answer":"3"},"solution":"直接相加。"}]}
```

只分发允许转载的内容。公开源仓库不包含成员信息或受限题目。
