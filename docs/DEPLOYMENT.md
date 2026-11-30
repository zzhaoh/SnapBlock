# 前端独立构建和部署

前端只通过 HTTP 访问 Go 后端。构建仅需本仓库、Node 和 pnpm，不依赖后端源码或相邻目录。公共协议由 protocol.lock.json 固定版本与 SHA-256，同步脚本自动获取 JSON 缓存；几何算法在 packages/core、packages/blocks 以及 apps/web/src/lib/pattern-engine。

构建会校验 apps/web/src/contracts/catalog.json。升级协议时先按 [协议管理](PROTOCOL.md) 更新版本配置并运行同步命令，再提交锁文件和生成的缓存。Docker 构建无需下载协议，不需要 Shared 服务或 Node 公共包。

## 本机开发

复制 .env.example 为 .env，使用 SNAPBLOCK_API_PROXY 指向后端 HTTP 地址，执行 pnpm install --frozen-lockfile、pnpm dev。Vite 将 /api/ 与 /admin/ 转发到后端，浏览器使用同源 cookie/CSRF。

## 容器

在本仓库运行 docker compose build，然后配置 BACKEND_URL 并运行 docker compose up -d。该 Compose 仅运行前端 Nginx，不会构建或启动后端。

BACKEND_URL 必须是 Nginx 容器可以访问的 HTTP 地址。默认 host.docker.internal:8000 适合同机开发；后端若只绑定宿主机 127.0.0.1，Linux 桥接容器无法访问。此时应让后端绑定可达的私有网卡，或开发时使用 API_BIND_ADDRESS=0.0.0.0 并限制防火墙访问。生产使用专用私网地址/服务域名，不将数据库或 Redis 暴露。

生产 TLS 可以由独立网关终止。若需要前端 Nginx 自行终止 TLS，设置 TLS_CERT_DIR 指向包含 fullchain.pem 和 privkey.pem 的目录，执行 `docker compose -f compose.yaml -f compose.production.yaml up -d --build`（Compose 2.24.4+），即可发布 80/443 并启用 HTTPS。证书不会打包进镜像。后端 PUBLIC_ORIGIN/APP_TRUSTED_ORIGINS 使用浏览器实际站点的 HTTPS 地址，APP_TRUSTED_PROXIES 仅配置受信任的反向代理地址。前端代理覆盖 X-Forwarded-For；登录和写请求仍校验 cookie 与 CSRF。

## AI 数据处理

前端从 HTTP 获取 AI 裁片 JSON，在浏览器校验曲线、自交、缝份和配缝，并生成 SVG。用户编辑数据后立即重新检查；不通过时可通过 /api/jobs/{id}/revise/ 提交反馈让 AI 修正，或手动修改/取消。后端保存确认后的原始打版 JSON，不产生 SVG，也不声称完成服务端几何验证。

云项目支持旧可编辑项目文档和新打版 specification。打开 specification 时由前端转换为可编辑项目；保存编辑结果继续使用现有云项目接口与版本校验。
