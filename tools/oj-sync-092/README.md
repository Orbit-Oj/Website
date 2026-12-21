# Orbit OJ 0.9.2 助手与站内记录同步补丁

配套 [Orbit OJ Helper 0.9.2](https://github.com/Orbit-Oj/Releases/raw/refs/heads/main/helper/Orbit-OJ-Helper-0.9.2.zip)。本目录只包含增量补丁与回归测试。不要直接把它上传到 Pages。请用当前正式站的完整发布目录作为输入，保留其团队、文章、IDE 和数据库配置。勿将验收环境备份当成生产输入。

在本目录下使用 Python 3 和 Node.js 24，以下假设原始目录为 ../current-dist，输出目录尚不存在，助手 ZIP 位于本目录。

```sh
python3 patch.py ../current-dist Orbit-OJ-Helper-0.9.2.zip ../updated-dist
node test-site.mjs ../updated-dist
unzip -q Orbit-OJ-Helper-0.9.2.zip -d helper-092
npm install --ignore-scripts --no-save --no-audit --no-fund linkedom@0.18.15
node check-092.mjs
node test-return.mjs
node test-092.mjs ../updated-dist
```

脚本校验插件 SHA-256、页面结构和旧缓存摘要，重算脚本 CSP、构建标识和缓存摘要，校验前端语法，成功后写入新目录。只修改 preview.html、app-cache-sw.js、helper-edge-privacy.html 和 orbit-oj-helper.zip。逐字节比对 _worker.js，不写数据库，不自动部署。若新版源码结构有变化，先核对后合并。

- 保留 0.8.4 手动读取，0.9.2 增加自动翻页和显式选择上云，避免用 UID 搜索用户名。已归档的待评测记录允许补上最终判定，保留管理员修订。
- CF 与 AtCoder 从本站跳转提交后，回站时分开处理两个平台。最多各查询三次，自动查询间隔至少 22 秒，遵守限流响应，页面隐藏时暂停。AtCoder 只回查待同步的题目。
- 使用新版页面标记避免插件和网站同时补查。测试使用模拟页面、模拟原站响应和内存存储，调用实际 Worker 的成绩接口函数。没有向生产库写入模拟记录。

上传前在独立环境验证登录、同步及其他模块。切换生产前需确认输入未落后于线上部署。
