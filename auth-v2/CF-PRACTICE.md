# OAuth 导入 Codeforces 本人练习记录

仅限已登录且 CF 绑定已审核通过的成员。手动点一次导入会从 [Codeforces 官方 `user.status` 接口](https://codeforces.com/apiHelp/methods#user.status) 读取最近 20 条；如果还有数据，可逐次点「下一批」，一次浏览最多 200 条。翻页期间若有新提交，原站列表可能移动；重复记录按提交编号更新而不会新建副本。它不是自动同步，也不发题到原站评测。

- 仅用官方匿名公开接口。不带密码、API Key、登录 Cookie 或 GitHub 凭证，不请求或存储源码。只导入常规比赛中、当前绑定账号在提交作者中唯一列出的条目；排除团队和 Gym。官方 `OK` 映射为 `AC`；部分得分、未知结果等不算做过。没有洛谷、AtCoder 或其他来源。
- 记录只显示给网站当前绑定的本人；组内其他成员不能浏览此接口导入的个人记录。绑定撤销后，不再继续导入和展示；原有独立归档不受影响。
- 每个账户至少间隔 20 秒，每 UTC 日最多 30 批；站点共享保护窗口 2.5 秒，不会为一次点击循环请求或自动重试。以接口 `Retry-After` 为准。
- 部署到全新数据 D1 时先应用 `0006_cf_practice.sql`，再设置 `ORBIT_CF_PRACTICE_IMPORT=enabled`。仅 `d1-durable` 和正式 OAuth 写入已启用时可用。不修改旧站或真实 GitHub 仓库。

前端契约：`/api/me.cfPracticeImport === true` 时在 CF 已绑定卡片显示按钮。`POST /api/oj/submissions` 请求体为 `{id:<UUIDv4>, op:'sync', p:{oj:'cf',cursor:0}}`。同一个点击网络超时重试复用原 ID；下一批用新 ID，`cursor` 必须等于 `/api/oj/records.sync['cf:'+handle.toLowerCase()].next`（为空时隐藏下一批）。不能传入手填用户名、原站 URL 或待保存成绩。成功取 `{summary}`，刷新 records。常见失败：`cf_binding_required`、`cf_cursor_changed`、`rate_limited`、`cf_unavailable`；原站失败不写入任何成绩或游标。
