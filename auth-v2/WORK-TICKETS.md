# OAuth 站务工单

仅在新版 /app 提供，使用现有 GitHub OAuth 会话和 D1 数据库；不接受 PAT、
客户端指定角色或用户 ID，不写 GitHub Issues/仓库。普通成员可以查看自己的
工单；所有经核实的管理员（包括站内特殊管理员）可以查看与处理全部工单。
关闭 postTickets 后，普通成员不能创建或回复，但仍可以查看历史；管理员
处理权与基础发工单权限分离。已解决的工单只有管理员可重新打开。

工单及处理记录保存在私有 D1（不是端到端加密，也不复用邮件加密密钥）。
请勿提交密码、访问令牌等敏感信息。状态变更留痕；正文按纯文本展示。
请求 UUID 去重，修订号防止并发覆盖。新建最多 20 件/日，每账号
最多 10 次写入/分钟及 100 次/日；一个工单最多 200 条处理记录。
列表每页 50 项。首版不含附件、邮件提醒、全文搜索。

## 发布

1. 先部署到隔离的测试环境，备份正式 D1、确认此前迁移已执行。
2. 应用新增迁移 `0010_work_tickets.sql`。不修改现有成员/邮箱/题库数据。
3. 用 `node auth-v2/build.mjs --with-read-preview` 构建新版 Worker 与前端；
   在已启用 enrollment、member permissions、D1 durable、preview 的环境
   中新增 `ORBIT_WORK_TICKETS=enabled`。
4. 用两个批准的普通测试账号和一个管理员验证新建、隔离、回复、状态变化、
   撤销权限与重新登录。生产数据不应用于这些测试。
5. 测试通过后才在生产启用。回滚时关闭工单开关，保留迁移与工单内容；
   绝不删除数据库表。既有题库权限、OAuth 登录和信箱不受工单开关影响。

## 本地验证

- Node.js 22.13+：`node --test auth-v2/tests/work-tickets.test.mjs`（真实 SQLite、
  D1 接口适配器；不是 Cloudflare 线上环境）。
- `node --test tests/orbit-v2-reader.test.mjs` 验证同源访问及客户端数据检查。
- `node build.mjs` 和 OAuth 拆分前端构建。
- 实际 Workers/D1 部署及浏览器端验收仍需按上面的步骤完成。
