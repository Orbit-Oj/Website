# 发布 Orbit OJ 网页

这个工作流只部署公开网页外壳和固定版本的本地 C++17 编译器；不会部署题库、站内信、提交记录、成员文件或 GitHub 凭据。网页本身可公开访问，现有邀请与私库权限仍用于保护成员功能和数据。请勿把私有文件加入发布目录。

## 第一次发布

1. 在 [Website 仓库 Pages 设置](https://github.com/Orbit-Oj/Website/settings/pages) 的 **Build and deployment → Source** 选择 **GitHub Actions**。请不要选「从分支部署」；分支不包含大体积编译器文件。
2. 打开 [Publish Orbit OJ to GitHub Pages](https://github.com/Orbit-Oj/Website/actions/workflows/pages.yml)，点 **Run workflow**，选择 **main**。只有手动运行 main 才能发布。
3. 等 build 和 deploy 均成功，再打开 deploy 步骤给出的 **Page URL**。后续发布也是同一个入口。如果组织有环境审批，需先通过审批。

编译器资源由构建脚本在发布时下载并验证 SHA-512。装入 Pages 工件，不提交到 Git；浏览器只从同域读取这些文件，编译、样例和自定义输入仍完全在浏览器内运行。首次打开本地测试需加载约 104 MB 的未压缩编译器与运行库。Pages 工作流没有配置或开启 Pages 的权限；它只会部署到这个仓库已经设置的 Pages。

## 验收

先在准确的 Pages URL 打开自编题，运行一组样例和一组自定义输入。再确认编译器的 .wasm 文件返回成功且内容类型为 application/wasm。不能把合并到 main 或上传工件等同于成功上线。

离线预览包仍可用本机 HTTP 静态服务器启动。网页外壳的离线缓存不保证保存全部编译器文件。

