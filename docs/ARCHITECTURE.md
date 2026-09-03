# SnapBlock 技术架构

本文描述 SnapBlock 的整体架构、各模块实现原理、数据流，以及当前版本在**前后端与数据库**方面的设计边界与扩展方向。

---

## 1. 架构总览

SnapBlock 采用 **pnpm Monorepo**，将「打版算法」与「版型数据」从 UI 中剥离，便于复用与测试。

```
┌─────────────────────────────────────────────────────────────┐
│                     apps/web (Vue 3 SPA)                      │
│  BlockSelector · ParamPanel · PatternCanvas · pattern store │
└───────────────────────────┬─────────────────────────────────┘
                            │ workspace import (dev: Vite alias)
                            ▼
┌─────────────────────────────────────────────────────────────┐
│                  packages/blocks                            │
│  BlockDefinition 实现 · ALL_BLOCKS 注册表                   │
│  swim/ · yoga/                                              │
└───────────────────────────┬─────────────────────────────────┘
                            │ depends on
                            ▼
┌─────────────────────────────────────────────────────────────┐
│                  packages/core                              │
│  types · geometry · stretch/engine                          │
└─────────────────────────────────────────────────────────────┘
```

### 1.1 部署形态（当前 0.1）

| 层级 | 技术 | 说明 |
|------|------|------|
| 客户端 | 静态 SPA | Vite 构建为 HTML/JS/CSS，可部署到任意静态托管 |
| 应用服务 | **无** | 没有 Node/Java 等独立 API 服务 |
| 数据库 | **无** | 未使用任何 DB；状态仅在浏览器内存 |
| 前后端通信 | **无 HTTP API** | 不发起打版相关的 REST/GraphQL 请求 |

打版计算在**用户浏览器主线程**同步完成，延迟极低，适合「即改即看」的交互；代价是无法多端同步、刷新页面后参数丢失。

### 1.2 与未来后端的边界

若后续增加后端，建议职责划分：

| 职责 | 建议归属 |
|------|----------|
| 裁片几何生成、松量/拉伸换算 | 仍可保留在 `@snapblock/core`（前后端同构或 WASM） |
| 用户、项目、历史版本、云端版型库 | 后端 + 数据库 |
| 重型导出（DXF 排版、PDF 工艺单） | 可先浏览器，量大再迁服务端 |

当前代码**未预留** API 客户端层；扩展时可在 `apps/web` 增加 `services/` 或在 monorepo 新建 `apps/api`。

---

## 2. 数据流与「前后端交互」

### 2.1 运行时数据流（现状）

```mermaid
sequenceDiagram
  participant U as 用户
  participant UI as Vue 组件
  participant S as Pinia pattern store
  participant B as blocks.generate()
  participant C as core 引擎/几何
  participant K as Konva 画布

  U->>UI: 选 Block / 改参数 / 改尺寸
  UI->>S: setParam / setMeasurement / blockId
  S->>B: block.generate(measurements, params, fabric)
  B->>C: bodyToCutWidth, bodyToCutLength, point...
  C-->>B: 数值结果
  B-->>S: PatternPiece[]
  S->>S: offsetPolygon (缝份)
  S-->>K: piecesWithSeam (computed)
  K-->>U: 裁片预览
```

**关键点**：

1. **无网络往返**：从改参数到出图，全程本地 TypeScript 计算。
2. **单向依赖**：`web → blocks → core`，`core` 不依赖 Vue。
3. **响应式链路**：Pinia `computed` 在 `measurements` / `params` / `fabric` 变化时自动重算 `pieces`。

### 2.2 状态存放位置

| 数据 | 存放 | 生命周期 |
|------|------|----------|
| 当前 Block ID | `pattern.blockId` | 内存，刷新丢失 |
| 人体尺寸 | `pattern.measurements` | 默认 `DEFAULT_MEASUREMENTS`，可改 |
| 款式参数 | `pattern.params` | 切换 Block 时 `resetParams` |
| 面料 | `pattern.fabricId` | 映射到 `DEFAULT_FABRICS` |
| 缝份 | `seamAllowance`, `showSeamAllowance` | 仅影响预览，不回写 Block |
| 生成裁片 | `pieces` (computed) | 每次派生，不持久化 |

### 2.3 数据库说明（明确：当前无）

本项目 **0.1 未接入任何数据库**，包括但不限于：

- 关系型：PostgreSQL、MySQL、SQLite
- 文档型：MongoDB
- 浏览器端：IndexedDB / localStorage（也未用于业务数据）

因此不存在 ORM、迁移脚本、连接池等基础设施。若产品需要「保存打版方案」，可选路径：

1. **短期**：`localStorage` 或下载 JSON 文件（纯前端）。
2. **中期**：新增 `apps/api` + PostgreSQL，存 `projects`、`snapshots`。
3. **长期**：版型块元数据也可入库，但 `generate()` 逻辑仍建议以代码包形式版本化发布。

---

## 3. 包与模块详解

### 3.1 `@snapblock/core`

**职责**：打版领域的**领域模型**与**纯函数**算法，无 UI、无 I/O。

#### 3.1.1 `types.ts` — 领域类型

| 类型 | 作用 |
|------|------|
| `Point2D` | 平面坐标，单位 cm |
| `FabricPreset` | 面料：横向/纵向拉伸率、负松量比例 |
| `BodyMeasurements` | 人体净尺寸（腰、臀、大腿、内长） |
| `PatternPiece` | 单片裁片：闭合多边形顶点、布纹角 |
| `BlockDefinition` | 版型块契约：`generate()` + `paramSchema` |
| `DEFAULT_FABRICS` / `DEFAULT_MEASUREMENTS` | 内置默认值 |

`BlockDefinition.generate` 签名：

```ts
(measurements, params, fabric) => PatternPiece[]
```

所有 Block 必须实现该接口，保证 `blocks` 包与 `web` 解耦。

#### 3.1.2 `stretch/engine.ts` — 弹性面料换算

泳装/瑜伽大量使用弹性针织料，成衣围度需同时考虑 **负松量（ease）** 与 **面料拉伸率（stretch）**。

计算链（横向围度示例）：

```
人体围度 G
  → 目标成衣围度 T = G × (1 - negativeEase)
  → 裁片围度 C = T / stretchWidth
  → 半宽（对称裁片）= C / 2
```

对应 API：

| 函数 | 公式/含义 |
|------|-----------|
| `targetGirth(body, negativeEase)` | `body × (1 - negativeEase)` |
| `cutGirth(target, stretchRatio)` | `target / stretchRatio` |
| `bodyToCutWidth(body, fabric, half?)` | 横向一步到裁片宽/半宽 |
| `bodyToCutLength(length, fabric)` | 纵向：`length / stretchLength` |

**设计说明**：

- `stretchWidth: 0.75` 表示面料可拉至原长的约 175%，裁片需按比率缩小。
- 纵向裤长等用 `stretchLength`，与横向分开，符合针织布经纬向性能差异。
- 单元测试见 `engine.test.ts`，防止公式回归。

#### 3.1.3 `geometry/point.ts` — 二维几何

| 函数 | 用途 |
|------|------|
| `point(x, y)` | 构造顶点 |
| `boundingBox` | 裁片包围盒，供画布排版 |
| `centroid` | 多边形中心（预留） |
| `translate` | 平移顶点 |
| `offsetPolygon` | 顶点法向外扩，**缝份预览**用 |

`offsetPolygon` 为逐顶点平均法向的简化算法，适合 MVP 预览，**非**工业级刀模偏移（尖角、自交未特殊处理）。

---

### 3.2 `@snapblock/blocks`

**职责**：具体款式的 **Block 实现** 与 **注册表**。

#### 3.2.1 版型块实现模式

每个 Block 通常包含：

1. **Params 接口**：款式可调参数（如浪高、脚口围）。
2. **私有 `generateXxxPiece()`**：根据 `BodyMeasurements`、`Params`、`FabricPreset` 计算顶点。
3. **导出 `BlockDefinition`**：`id`、`category`、`paramSchema`、`defaultParams`、`generate`。

示例（比基尼下装）逻辑要点：

- 用 `bodyToCutWidth(hip, fabric)` 得到臀围半宽，再乘款式系数。
- 主片 + 里布：里布顶点相对主片缩放（`shrink = 0.92`）。
- `category: 'swimwear'` 供 UI 分组。

示例（高腰瑜伽裤）逻辑要点：

- 前片/后片：腰、臀、大腿半宽分别换算，后片可略加大（如 `× 1.04`）。
- 裤长：`bodyToCutLength(inseam + rise, fabric)`。
- 腰头：全腰围裁片 × 腰头高度。
- 裆片：三角片，`grainAngle: 45` 示意斜纹。

#### 3.2.2 注册与查询

`packages/blocks/src/index.ts`：

- `ALL_BLOCKS`：所有可用 Block 数组。
- `getBlockById(id)`：按 ID 查找。
- 新增 Block 必须加入 `ALL_BLOCKS`，否则 UI 不可见。

**扩展约定**：

- 泳装放 `src/swim/`，瑜伽放 `src/yoga/`。
- `category` 仅 `'swimwear' | 'yoga'`，与 `BlockSelector` 分组一致。

---

### 3.3 `apps/web`

**职责**：参数编辑、状态管理、裁片可视化。

#### 3.3.1 技术选型

| 库 | 作用 |
|----|------|
| Vue 3 | 组件化 UI |
| Pinia | 全局打版状态 |
| Vite | 开发与构建；开发时 alias 到 `packages/*/src` 源码 |
| Konva + vue-konva | 2D 画布：多边形、虚线、布纹、标签 |

#### 3.3.2 `stores/pattern.ts` — 状态中枢

核心 `computed`：

```ts
pieces = block.generate(measurements, params, fabric)
piecesWithSeam = pieces + offsetPolygon (可选)
```

- `watch(blockId)` → `resetParams()`：切换款式时恢复默认参数。
- 不调用任何 `fetch` / `axios`。

#### 3.3.3 组件分工

| 组件 | 职责 |
|------|------|
| `BlockSelector` | 按 `swimwear` / `yoga` 分组展示 Block |
| `ParamPanel` | 面料、人体尺寸、款式滑条、缝份开关 |
| `PatternCanvas` | 将 `piecesWithSeam` 转为 Konva `v-line`；横向排版；滚轮缩放、`fitToView` |

画布渲染细节：

- **实线填充区域**：缝份外轮廓（`seamPoints`）。
- **虚线内轮廓**：净缝裁片线（`points`）。
- **红线**：布纹方向示意。
- 坐标系：Y 轴向下；通过 `boundingBox` 将各片从左到右排布。

#### 3.3.4 开发时模块解析

`apps/web/vite.config.ts` 将 workspace 包指向**源码**：

```ts
'@snapblock/core': '../../packages/core/src/index.ts'
'@snapblock/blocks': '../../packages/blocks/src/index.ts'
```

修改 `core` / `blocks` 后 HMR 即时生效，无需先 `pnpm build` 包。

生产构建时，依赖仍通过 workspace 解析；发布前应对各包执行 `pnpm build` 生成 `dist`（`package.json` 的 `main` 指向 `dist`）。

---

## 4. 构建与依赖关系

```
snapblock (root)
├── apps/web
│   ├── @snapblock/blocks (workspace)
│   └── @snapblock/core (workspace)
└── packages/blocks
    └── @snapblock/core (workspace)
```

| 命令 | 行为 |
|------|------|
| `pnpm dev` | 仅启动 `@snapblock/web` |
| `pnpm test` | 仅 `@snapblock/core` Vitest |
| `pnpm build` | 递归构建所有带 `build` 脚本的包 |
| `pnpm type-check` | 全工作区 `tsc --noEmit` / `vue-tsc` |

TypeScript 基线配置：`tsconfig.base.json`（`strict`、ES2022、ESM）。

---

## 5. 领域模型与 UI 的映射

```
BlockDefinition.paramSchema  →  ParamPanel 动态渲染 range 输入
BodyMeasurements           →  ParamPanel 四个 number 输入
DEFAULT_FABRICS            →  ParamPanel select
PatternPiece[]             →  PatternCanvas 多边形列表
```

`paramSchema` 字段：

```ts
{ key, label, unit: 'cm' | 'ratio' | 'deg', min, max, step }
```

Block 内 `params[key]` 与 schema 的 `key` 一一对应；改 UI 即改 `generate()` 入参。

---

## 6. 测试策略

| 范围 | 方式 | 覆盖 |
|------|------|------|
| `core` 拉伸引擎 | Vitest 单元测试 | `targetGirth`、`cutGirth`、`bodyToCutWidth` |
| `blocks` | 暂无 | 可对固定 measurements 快照顶点 |
| `web` | 暂无 | 可引入 Vitest + Vue Test Utils 或 E2E |

算法包保持纯函数，是测试投入性价比最高的层级。

---

## 7. 安全与性能（当前）

- **无鉴权**：静态页面，无用户体系。
- **无敏感数据上传**：人体尺寸不上传服务器。
- **计算量**：Block 仅生成少量多边形，单次 `generate` 在毫秒级；主线程足够。
- **若裁片/顶点数量大增**：可考虑 Web Worker 调用 `generate`，或 WASM 编译 `core`。

---

## 8. 版本能力矩阵

| 能力 | 0.1 现状 | 备注 |
|------|----------|------|
| 参数化打版 | ✅ | 本地同步 |
| 双线品类 UI | ✅ | swim / yoga |
| 缝份预览 | ✅ | 简化 offset |
| 裁片导出 | ❌ | |
| 项目保存 | ❌ | 无 DB / 无 localStorage |
| 后端 API | ❌ | |
| 数据库 | ❌ | |
| 用户账号 | ❌ | |

---

## 9. 推荐阅读顺序（源码）

1. `packages/core/src/types.ts` — 理解领域语言  
2. `packages/core/src/stretch/engine.ts` — 理解松量/拉伸  
3. `packages/blocks/src/yoga/high-waist-leggings.ts` — 复杂多片示例  
4. `apps/web/src/stores/pattern.ts` — 状态与派生  
5. `apps/web/src/components/PatternCanvas.vue` — 预览管线  

---

## 10. 文档维护

- 产品简介、命令、版型列表：根目录 `README.md`  
- 架构与实现原理：本文 `docs/ARCHITECTURE.md`  
- 开发计划总览：`docs/PATTERN_CAD_FEATURES.md`；绘图模块详案：`docs/plans/DRAWING.md`  

当引入后端或数据库时，应在本文件 **§1.1、§2.3** 增补实际技术选型（框架、表结构、API 列表），并同步更新 `docs/plans/INFRASTRUCTURE.md` 与 README 的「技术栈」表。
