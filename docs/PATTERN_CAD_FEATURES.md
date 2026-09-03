# SnapBlock 开发计划总览

服装平面打版（Flat Pattern CAD）能力按 **四个模块** 拆分规划。

**2025-09 策略调整**：绘图模块在 **W3–W4（曲线缝份 + 校验）** 阶段 **暂停后续 P0**（W4 泳装专项、对条/刀口、DXF 导出等 backlog）；**优先建设基础设施服务 + AI 模块**，为云端同步、AI 出板与预览图打基础。

图例：✅ 已有 · 🟡 部分有 · ❌ 没有 · ⏸ 暂停

---

## 模块划分

| 模块 | 文档 | 状态 | 说明 |
|------|------|------|------|
| 绘图模块 | [plans/DRAWING.md](./plans/DRAWING.md) | ⏸ **暂停（M1 已达）** | W1–W3–W4 核心已交付；余下 P0 进 backlog |
| **基础设施服务** | [plans/INFRASTRUCTURE.md](./plans/INFRASTRUCTURE.md) | **进行中（P0）** | API、鉴权、DB、云同步、文件存储 |
| **AI 模块** | [plans/AI.md](./plans/AI.md) | **进行中（P0）** | 文案出板、校验闭环、预览图（依赖基础设施） |
| 排版放料模块 | [plans/LAYOUT_NESTING.md](./plans/LAYOUT_NESTING.md) | 占位 | 排料、放码（依赖稳定 DXF 导出） |

---

## 产品流水线（修订）

```text
┌─────────────────────────────────────────────────────────────┐
│  基础设施服务 ★ 当前重点                                       │
│  鉴权 · 项目 API · PostgreSQL · 文件存储 · 任务队列             │
└───────────────────────────┬─────────────────────────────────┘
                            │
          ┌─────────────────┴─────────────────┐
          ▼                                   ▼
┌─────────────────────┐             ┌─────────────────────┐
│  AI 模块 ★ 当前重点   │             │  绘图模块 ⏸ 维护态    │
│  文案出板 · 校验闭环  │◄──契约──────│  Block / 校验 / 画布  │
│  设计图 / 模特预览    │             │  （W4+ 待恢复）       │
└──────────┬──────────┘             └──────────┬──────────┘
           │                                    │
           └────────────────┬───────────────────┘
                            ▼
                  ┌─────────────────┐
                  │ 排版放料（后续）  │
                  └─────────────────┘
```

---

## 阶段路线图（2025 Q4 起）

| 阶段 | 模块 | 交付 | 周期（估） |
|------|------|------|------------|
| **I1** | 基础设施 | Monorepo `apps/api`、健康检查、OpenAPI | 1 周 |
| **I2** | 基础设施 | 用户注册/登录（JWT）、项目 CRUD API | 1–2 周 |
| **I3** | 基础设施 | PostgreSQL 模型、`.snapblock` 云存储、Web 接 API | 2 周 |
| **A1** | AI | `AiDraftRequest/Result` 契约、文案 → Block+params（K1） | 1–2 周 |
| **A2** | AI | AI 结果过 `validatePatternPiece` 再入库（K4） | 1 周 |
| **A3** | AI | 异步任务 + 款式设计图 / 模特预览（K5/K6，MVP） | 2–3 周 |
| ⏸ | 绘图 | W4 stretch test、W5–W9 对条/刀口/DXF | backlog |

详细周计划见各模块文档。

---

## 绘图模块进度摘要（暂停点）

详见 **[plans/DRAWING.md](./plans/DRAWING.md)**。

| 阶段 | 状态 |
|------|------|
| W1 – W3–W4 | ✅ 核心已交付 |
| W4 泳装 stretch test / 弹性边 | ⏸ backlog |
| W5–W6 对条 / 刀口 | ⏸ backlog |
| W9 AAMA DXF 导出 | ⏸ backlog |

---

## 模块依赖（修订）

```text
packages/core + blocks（共享契约，前后端同构）
    ↓
基础设施 I1–I3（API + DB）
    ↓
AI A1–A3（网关 + 任务；读写项目 API）
    ↓
Web 从 localStorage 迁移为「API 优先 + 本地缓存」
    ↓
（恢复）绘图 W4+ / 排版放料
```

---

## 后端仓库策略

**推荐：在 SnapBlock monorepo 内新增 `apps/api`**（不要单独新建仓库，也不要用根目录随意的 `backend/` 夹）。

| 方案 | 建议 |
|------|------|
| **`apps/api` + 可选 `packages/db`** | ✅ 推荐。与 `apps/web`、`packages/core` 共享类型与版本 |
| 根目录 `backend/` | 🟡 可行但不一致，破坏现有 `apps/*` 约定 |
| **全新独立 Git 仓库** | ❌ 早期不推荐。类型重复、联调成本高；团队/部署完全分离后再拆 |

理由：`Project` / `PatternPiece` 等模型已在 `@snapblock/core`； monorepo 内 API 可直接 import 校验与类型，AI 模块也可复用同一服务。

---

## 相关文档

- [ARCHITECTURE.md](./ARCHITECTURE.md) — 技术架构（§1.2 后端边界）
- [plans/DRAWING.md](./plans/DRAWING.md) — 绘图模块（暂停点与 backlog）
- [plans/INFRASTRUCTURE.md](./plans/INFRASTRUCTURE.md) — 基础设施（I1–I3 详计划）
- [plans/AI.md](./plans/AI.md) — AI 模块（A1–A3 详计划）
- [plans/LAYOUT_NESTING.md](./plans/LAYOUT_NESTING.md) — 排版放料（占位）
