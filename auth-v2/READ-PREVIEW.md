# OAuth 同源只读预览
这是独立的 HTTPS 预览构建，默认的 `node build.mjs` 仍生成原有 Token 版，现有 Pages 发布不变。

```sh
node build.mjs --auth-v2-read /tmp/orbit-reader-preview/index.html
CHROME=/path/to/chrome ORBIT_PREVIEW=/tmp/orbit-reader-preview/index.html node tests/orbit-v2-reader-browser.cjs
```

构建参数必须指定单独的输出，禁止覆盖仓库的 `index.html`。预览部署须将生成的文件作为 Worker 同源的首页，在 `/` 提供。不支持将预览放在旧 GitHub Pages 并跨域调用 Worker，也不要为此新增 CORS 或向浏览器注入任何 GitHub 令牌。

预览只请求固定同源接口：
- 登录 `/auth/start`，退出 `POST /auth/logout`。
- 读取 `/api/oj/profile`、`/api/oj/catalog` 和 `/api/oj/records`。
- 把受限格式的 gzip 题库分片和 PDF 从 `/api/oj/catalog-file/<受限路径>` 读取，继续核对清单哈希。不会使用旧版的 GitHub 原始文件路径。

预览保留本机题包、草稿、收藏和纯本机训练功能；不读信箱、私有源码或旧版独立题面文件，不提供小组远端写入、自动同步、注册 Issue 或管理员审批，不读本机旧 Token。没有编译器资源时，另按原有流程为预览静态资产提供相同版本的 IDE 文件；OAuth 入口本身不安装编译器。未将预览部署到线上，浏览器测试使用模拟服务而不是真实组织成员。
