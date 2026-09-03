# SnapBlock

轻量 **泳装 & 瑜伽服** 参数化打版工具 — 选版型块（Block），调人体尺寸与款式参数，画布即时预览裁片。

当前版本为 **0.1（技术 MVP）**：核心打版逻辑在浏览器本地运行，无需后端与数据库。

## 功能概览

| 能力 | 说明 |
|------|------|
| 双线版型 | 泳装、瑜伽服分类选择，各自独立 Block 库 |
| 参数化生成 | 人体净尺寸 + 弹性面料预设 + 款式滑条 → 自动生成多片裁片 |
| 弹性计算 | 负松量、横向/纵向拉伸率换算裁片围度/长度 |
| 即时预览 | Konva 画布展示裁片轮廓、缝份线、布纹方向 |
| 缝份预览 | 可开关、可调缝份宽度（几何外扩近似） |

### 内置版型块

| 分类 | ID | 名称 | 裁片 |
|------|-----|------|------|
| 泳装 | `swim-bikini-bottom` | 比基尼下装 | 主片、里布 |
| 瑜伽 | `yoga-high-waist-leggings` | 高腰瑜伽裤 | 前片、后片、腰头、裆片 |

> 几何为示意级多边形，用于验证架构与交互；后续可替换为工业曲线与更多品类。

## 技术栈

- **Monorepo**：pnpm workspace
- **核心库**：TypeScript（`@snapblock/core`、`@snapblock/blocks`）
- **前端**：Vue 3、Pinia、Vite、Konva / vue-konva
- **测试**：Vitest（`core` 拉伸引擎单元测试）
- **持久化 / 后端**：暂无（见 [技术架构文档](./docs/ARCHITECTURE.md)）

## 项目结构

```
SnapBlock/
├── packages/
│   ├── core/       类型、几何、拉伸/松量引擎
│   ├── blocks/     泳装 / 瑜伽版型块实现
│   └── platform/   浏览器 / 桌面平台抽象
├── apps/
│   ├── web/        Vue 3 UI（浏览器 + 桌面共用）
│   └── desktop/    Tauri 2 桌面壳（安装包分发）
├── docs/
│   ├── ARCHITECTURE.md           技术架构与模块原理
│   ├── PATTERN_CAD_FEATURES.md   开发计划总览（四模块索引）
│   └── plans/
│       ├── DRAWING.md            绘图模块（当前 P0，含详细路线图）
│       ├── LAYOUT_NESTING.md     排版放料（占位）
│       ├── AI.md                 AI 生成 / 预览（占位）
│       └── INFRASTRUCTURE.md     基础设施服务（占位）
└── README.md
```

## 快速开始

**环境**：Node.js ≥ 20，[pnpm](https://pnpm.io/) ≥ 9

```bash
pnpm install
pnpm dev
```

浏览器打开 http://localhost:5173

## 开发命令

```bash
pnpm dev              # 浏览器开发（Vite，http://localhost:5173）
pnpm dev:desktop      # 桌面壳开发（Tauri + 同一套 Web UI）
pnpm test             # 运行 core 单元测试
pnpm type-check       # 全工作区 TypeScript 检查
pnpm build            # 构建 core、blocks、platform、web
pnpm build:desktop    # 构建桌面安装包（需 Rust + Tauri 环境）
```

### 浏览器 vs 桌面安装包

| 模式 | 命令 | 说明 |
|------|------|------|
| 浏览器 | `pnpm dev` | 日常开发，HMR 最快 |
| 桌面版 | `pnpm dev:desktop` | 同一 UI，原生打开/保存 `.snapblock.json` |

平台差异通过 `@snapblock/platform` 抽象；UI 与打版逻辑仍只在 `apps/web` 维护一份。

单独预览 Web 生产构建：

```bash
pnpm --filter @snapblock/web build
pnpm --filter @snapblock/web preview
```

## 架构说明（简版）

```
用户操作 (Vue UI)
    ↓
Pinia (pattern store) — 内存状态，刷新即丢失
    ↓
BlockDefinition.generate() — @snapblock/blocks
    ↓
bodyToCutWidth / 几何 — @snapblock/core
    ↓
PatternPiece[] → Konva 画布渲染
```

- **无独立后端服务**：打版在浏览器同步计算。
- **无数据库**：未接入 MySQL / PostgreSQL / SQLite 等；项目、纸样不落盘（后续可扩展）。

详细设计、数据流、扩展路线见 **[docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)**。

## 新增版型块（开发者）

1. 在 `packages/blocks/src/swim/` 或 `yoga/` 下实现 `BlockDefinition`。
2. 在 `packages/blocks/src/index.ts` 的 `ALL_BLOCKS` 中注册。
3. 运行 `pnpm dev`，侧边栏会自动按 `category` 分组展示。

## 路线图（规划）

开发计划按四模块拆分，**当前优先绘图模块**，详见 [docs/plans/DRAWING.md](./docs/plans/DRAWING.md) 与 [docs/PATTERN_CAD_FEATURES.md](./docs/PATTERN_CAD_FEATURES.md)。

- [ ] **绘图**：CadEngine 统一、镜像/对称、工业缝份、刀口对条、DXF/PDF 导出
- [ ] **排版放料**：排料、放码（占位，见 `docs/plans/LAYOUT_NESTING.md`）
- [ ] **AI**：出板、设计图 / 预览图（占位，见 `docs/plans/AI.md`）
- [ ] **基础设施**：用户、云端项目（占位，见 `docs/plans/INFRASTRUCTURE.md`）

## 许可证

私有项目（`package.json` 中 `"private": true`）。对外发布前请自行补充 License。
