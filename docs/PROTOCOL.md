# 协议版本和自动获取

Shared 只维护语言无关的数据规范。前端的版本配置、下载工具、Ajv 接入、TypeScript 类型和几何实现均属于本仓库，不从 Shared 安装 npm 包。

## 锁文件与缓存

根目录 protocol.lock.json 包含 version、sha256、urlTemplate。version 必须等于下载文件的 contractVersion；sha256 固定 catalog.json 原始字节；urlTemplate 是可选的版本化 HTTPS 地址，必须包含 {version}。当前没有远程地址，因此保持空字符串。

同步工具会自动写入 apps/web/src/contracts/catalog.json。该缓存及锁文件一起提交，用于独立和离线构建。Git 属性禁止对缓存自动转换换行，否则摘要会变化。缓存不是新的协议维护源。

## 当前使用本地 Shared

在前端根目录执行：

```powershell
pnpm protocol:sync --source D:\SnapBlock-Shared
pnpm protocol:check
pnpm protocol:test
```

--source 也可指定单个 catalog.json 或下载 URL。它只覆盖这一次的来源，不把本机路径写入配置，也不会自动修改锁定版本和摘要。内容不符时拒绝更新并保留已有缓存。

## 接入远程发布

远程可使用 GitHub Release 或内部制品服务，例如将 urlTemplate 配置为 `https://github.com/OWNER/REPO/releases/download/v{version}/catalog.json`。OWNER/REPO 只是格式示例，不是已发布仓库；当前未创建远程，也未实际发布。私有下载接口如需 Bearer token，可通过 PROTOCOL_DOWNLOAD_TOKEN 环境变量提供，不能写进配置、URL 或源代码；接口必须能直接返回 JSON，而不是登录页。GitHub 私有 Release 网页地址不保证支持这种认证，需使用可认证的制品网关或对应下载接口。

```sh
pnpm protocol:sync
pnpm protocol:sync --refresh
pnpm protocol:check
```

默认优先使用经过校验的缓存；缺失或失配时按锁定版本下载。--refresh 强制从来源重新获取；--check 不访问网络，发现缺失、摘要不符或版本不符直接失败。下载有超时、大小限制和重定向检查，失败不会覆盖原文件。只支持 HTTPS；本机 HTTP 仅用于自动化测试。

## 升级流程

1. 在 Shared 修改规范并发布新版本，得到该版本的 SHA256SUMS。已有版本不覆盖。
2. 修改本仓库 protocol.lock.json 的 version 和 sha256，再运行同步命令。无远程时加 --source 即可，不需要手动复制文件。
3. 执行 `pnpm protocol:test`、`pnpm --filter @snapblock/web test` 和 `pnpm build:web`，审核协议及客户端兼容性变化。
4. 提交锁文件、自动生成的缓存和必要接入改动，再部署前端。Go 后端在其仓库通过自己的工具升级；破坏兼容的变化需协调发布。

CI、Web 构建和 Docker 均检查缓存。开发启动优先检查缓存，有远程且缓存缺失时自动下载。部署和运行不会调用 Shared 服务，也不会自动追踪最新协议。
