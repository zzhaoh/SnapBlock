# 前端协议接入

catalog.json 是由本仓库 scripts/sync-protocol.mjs 自动获取的协议缓存，版本与原始字节摘要由根目录 protocol.lock.json 锁定。它随源代码提交，使 CI、Docker 和离线构建可复现；不得手动修改此文件。

从前端根目录执行 `pnpm protocol:sync --source D:\SnapBlock-Shared`；配置远程 urlTemplate 后执行 `pnpm protocol:sync`。完整操作见 docs/PROTOCOL.md。

JSON Schema 的 JavaScript/Ajv 接入、TypeScript 类型、几何检查和渲染均在前端仓库维护。Shared 没有 npm 包或 JavaScript 入口。
