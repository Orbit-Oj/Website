# AtCoder 原站提交后同步
- 新版 IDE 的 AtCoder 按钮复制当前草稿并打开该题的 AtCoder 原站提交页。Orbit OJ 不登录 AtCoder、不代填验证码或表单，也不代交源码。
- 已审核绑定本人 AtCoder 后，打开提交页时只在本机记住题号、比赛及打开时间。回到 Orbit OJ 会尝试一次；也可以在 IDE 或评测记录页点「同步刚才的 AtCoder 提交」。
- 读取 [AtCoder Problems 公共元数据 API](https://github.com/kenkoooo/AtCoderProblems/blob/master/doc/api.md)，只写属于该绑定账号、该题、该时间之后的真实记录；不读源码、密码或 Cookie。提供器可能比原站更新得慢，没查到不代表未提交。
- 每次最多保存该题最近 20 条匹配记录，以 AtCoder 提交编号去重。AT 与 CF 共用保守的查询限额；只在用户此前显式打开原站或点击同步时查询，不轮询。D1／原有 OAuth 权限不变。可用 `ORBIT_AT_RESULT_SYNC=disabled` 停止线上查询。
