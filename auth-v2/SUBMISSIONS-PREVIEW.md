# OAuth 试用：代码归档与外站账号审核

`POST /api/oj/submissions` 仅允许登录后从同站发出，传 JSON `{id, op, p}`，其中 `id` 是 UUIDv4，失败重试复用同一个 ID 和同样内容。成功返回 `{summary}`，以后端写入回执为准。

- `record`: `p={task,language,code}`，只存到预览数据源，不发往原站评测。记录列表不公开代码正文、路径或审核记录；此阶段也不提供源码读取入口。
- `bind`: `p={oj,handle}` 发起外站账号绑定；`review`: `p={ticket,accept,ownershipConfirmed?}` 审核；`unlink`: `p={oj,ticket}` 撤销。本人身份来自 OAuth 会话，而非请求体。站内、正式名册、所在仓库预览名册有不同角色时取较低者；管理员不能审核自己的绑定，按既有规则站长例外。验证一本通归属后才能提交 `ownershipConfirmed:true`。
- 请求受 48 KiB 传输上限、原业务规则请求大小、D1 每账号 6 次/分钟与 100 次/UTC 日限制。429 附 `Retry-After`。重复请求仍计入限流，但不会再次写入。冲突允许同请求 ID 重试，不强推、不覆盖已写入的历史。
- 只有同时启用只读路由、预览页、预览写入，并绑定实际预览存储，才会开放。应用 `migrations/0002_submissions_limits.sql`，不要覆盖或重建已有 OAuth 表。`/api/oj/records` 和 `/api/oj/profile` 和写入使用同一个被隔离的预览数据源，正式默认分支不会随着这些请求更新。
- 在正式切换前，需要用站长和普通成员的真实登录分别演练审批、撤权和归档；先只用测试代码与测试绑定，未完成验收不能把预览当成正式站。
