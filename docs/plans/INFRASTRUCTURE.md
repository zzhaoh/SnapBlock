# 基础设施服务开发计划

**状态：P0 进行中（2025-09 起优先于绘图模块后续阶段）**

本模块为 Web / 桌面客户端及 [AI 模块](./AI.md) 提供 **鉴权、持久化、文件存储与 API**。当前 0.1 为纯前端 + localStorage；目标形态为 **API 优先 + 本地缓存/离线兜底**。

---

## 1. 技术选型（建议）

| 层级 | 选型 | 说明 |
|------|------|------|
| 服务位置 | **`apps/api`**（monorepo 内） | 与 `apps/web` 同级，共享 `@snapblock/core` 类型 |
| 运行时 | Node.js 22+ | 与前端工具链一致 |
| 框架 | **Hono** 或 Fastify | 轻量、TypeScript 友好、易 OpenAPI |
| 数据库 | **PostgreSQL** | 项目/用户/版本；开发可用 Docker |
| ORM | **Drizzle** 或 Prisma | 迁移可版本化；可选 `packages/db` |
| 鉴权 | JWT + httpOnly cookie（或 Bearer） | 先单用户/小团队，后扩展 RBAC |
| 文件 | 本地磁盘（dev）→ S3 兼容（prod） | `.snapblock` JSON、导出物、AI 图片 |
| 任务队列 | BullMQ + Redis（A3 阶段） | AI 生图等长任务 |

**不推荐** 单独新建 Git 仓库：早期会重复维护 `Project` / `PatternPiece` 契约，联调成本高。待团队或部署完全独立后再考虑拆仓。

---

## 2. 目标目录结构

```text
SnapBlock/
├── apps/
│   ├── web/              # 现有 Vue SPA
│   ├── desktop/          # 现有 Tauri
│   └── api/              # ★ 新建 HTTP 服务
├── packages/
│   ├── core/             # 共享：类型、校验、几何（服务端可 import）
│   ├── blocks/           # Block 元数据（AI 文案出板需 block 列表）
│   ├── platform/         # 客户端平台抽象
│   ├── api-client/       # 可选：Web 用 typed fetch / SDK
│   └── db/               # 可选：Schema + migrations
```

---

## 3. 阶段计划

### I1 — API 骨架（约 1 周）

| 交付 | ID | 说明 |
|------|-----|------|
| `apps/api` 脚手架 | I7 | `pnpm dev:api`、健康检查 `GET /health` |
| OpenAPI / Swagger | I7 | 契约先行，供 Web 与 AI 对齐 |
| 环境配置 | — | `.env.example`、Docker Compose（Postgres + Redis 可选） |
| CI | — | `api` 类型检查 + 单测 |

**验收**：本地启动 API；Web 可通过环境变量指向 API 根地址。

---

### I2 — 鉴权与用户（约 1–2 周）

| 交付 | ID | 说明 |
|------|-----|------|
| 注册 / 登录 / 刷新 token | I4 | 邮箱+密码 MVP；OAuth 后续 |
| 当前用户 `GET /me` | I4 | |
| 请求鉴权中间件 | I4 | 保护项目路由 |
| 密码哈希 | — | argon2 或 bcrypt |

**验收**：Postman/前端可完成注册登录；未授权访问项目返回 401。

---

### I3 — 项目与云同步（约 2 周）

| 交付 | ID | 说明 |
|------|-----|------|
| DB 模型 | I8 | `users`, `projects`, `garments`, `project_versions`（可选） |
| 项目 CRUD | I1 | 对齐现有 `Project` / `GarmentItem` JSON 结构 |
| 服装 / 裁片读写 | I1 | `editablePieces`, `draftEntities`, `params` 等字段 JSONB |
| 导入导出 `.snapblock` | I2 | `POST /projects/import`, `GET /projects/:id/export` |
| Web 迁移 | I6 | `projectStore` 增加 API 模式；localStorage 作离线缓存 |
| 冲突策略 | I6 | Last-write-wins MVP；后续 CRDT/版本号 |

**验收**：同一账号两台浏览器打开同一项目数据一致；刷新不丢。

---

### I4 — 平台增强（backlog）

| 交付 | ID | 说明 |
|------|-----|------|
| 版本快照 | I3 | 手动/自动保存历史 |
| 团队协作 | I5 | 项目成员、只读/编辑 |
| 桌面 workspace 落盘 | — | `apps/desktop` + `@snapblock/platform` |
| 计费 / 用量 | — | 若 SaaS 化 |

---

## 4. 功能索引

| ID | 功能 | 优先级 | 阶段 | 现状 |
|----|------|--------|------|------|
| I1 | 项目 / 多服装 API | P0 | I3 | 🟡 仅客户端 |
| I2 | 文件导入导出 | P0 | I3 | 🟡 本地 |
| I3 | 版本历史 | P1 | I4 | 🟡 undo only |
| I4 | 用户账号 | P0 | I2 | ❌ |
| I5 | 权限 / 协作 | P1 | I4 | ❌ |
| I6 | 云同步 | P0 | I3 | ❌ |
| I7 | 后端 API 服务 | P0 | I1 | ❌ |
| I8 | 数据库 | P0 | I3 | ❌ |

---

## 5. 与绘图 / AI 的接口

- **读写**：API 存 whole-project JSON，结构与 `@snapblock/core` 的 `Project` 一致（无需服务端重算几何）。
- **校验**：服务端可选调用 `validatePatternPiece` 在保存前拒绝非法裁片（与 AI K4 共用）。
- **AI**：AI 路由挂在同一 `apps/api` 下（`/ai/*`），或后续拆 `apps/worker`；共享 DB 与队列。

---

## 6. 相关文档

- [开发计划总览](../PATTERN_CAD_FEATURES.md)
- [AI 模块](./AI.md)
- [ARCHITECTURE.md](../ARCHITECTURE.md)
