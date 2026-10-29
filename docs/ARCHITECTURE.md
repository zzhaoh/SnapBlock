# SnapBlock 技术架构

本文描述 SnapBlock 的整体架构、各模块实现原理、数据流，以及当前版本在**前后端与数据库**方面的设计边界与扩展方向。

---

## 1. 架构总览

SnapBlock 前端位于 `D:\SnapBlock`，保留 **pnpm Monorepo**，将「打版算法」与「版型数据」从 UI 中剥离，便于复用与测试。`apps/web`、`apps/desktop` 与 `packages/core`、`packages/blocks`、`packages/platform` 留在该仓库；后端已迁至 `D:\SnapBlock-Backend`，其独立 pnpm workspace 仅包含 `apps/pattern-engine`。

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
| 应用服务 | Django + DRF | 用户、云项目、订单、额度和内部运营后台 |
| AI Worker | Celery + LangGraph | 图片分析、人工确认、生成与检查点恢复 |
| 数据库 | PostgreSQL | Django 业务表和 LangGraph 检查点；Redis 仅为队列 |
| 文件 | OSS 私有存储 | 参考图和生成结果；开发模式可用私有本地目录 |
| 前后端通信 | 同站点 REST API | `/api/`；可撤销 Session、CSRF 与对象归属校验 |

本地打版计算仍在浏览器进行，平台存储保留本地工作区。云服务是可选能力，不影响离线编辑。Node 程序不是第二套业务后端，仅复用现有 TypeScript 引擎。

### 1.2 本地与后端的边界

当前职责划分：

| 职责 | 建议归属 |
|------|----------|
| 裁片几何生成、松量/拉伸换算 | 仍可保留在 `@snapblock/core`（前后端同构或 WASM） |
| 用户、项目、历史版本、云端版型库 | 后端 + 数据库 |
| 重型导出（DXF 排版、PDF 工艺单） | 可先浏览器，量大再迁服务端 |

API 客户端位于 `apps/web/src/services/cloud.ts`，云工作台位于 `views/CloudView.vue`；后端位于 `D:\SnapBlock-Backend\apps\backend`，Python 子目录布局不变，下节源码路径均相对该目录。部署和外部验收前提见 `D:\SnapBlock\README.md`；部署配置统一位于后端仓库。

### 1.3 后端源码职责边界

- `api/`：WSGI、URL 路由、请求/响应序列化、HTTP 接口、TOTP 运营后台。
- `worker/`：Worker 入口、异步任务、模型调用与 LangGraph 工作流执行。
- `beat/`：Beat 入口及周期时间表；只投递任务名称，不导入 Worker 执行代码。
- `service/`：共享 Django 模型、数据库迁移、认证、账务、项目、任务提交与确认、供应商和存储接入、Node 协议桥接。
- `config/`：共用 Django 配置及 Celery 应用工厂；不在包导入时注册任务。

API 通过 `service/jobs.py` 在数据库事务中提交任务与 Outbox，不直接调用 Worker；Worker 执行 `worker/ai.py` 中的工作流，并复用共享业务规则。API 和 Beat 的入口不会加载模型调用 SDK 或 LangGraph 执行代码。三个服务仍共用一个镜像，并非三套数据库或独立微服务。

模型的 Django app label 继续为 `service`，表名、权限标识、迁移文件和既有 LangGraph 节点名均保留。Celery 通过显式任务名称 `service.tasks.*` 兼容拆分前的队列消息；该名称是消息协议标识，实际 Python 实现位于 `worker/tasks.py`。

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
| 当前 Block ID | 活动服装与 `pattern.blockId` | 随平台工作区保存 |
| 人体尺寸 | `pattern.measurements` | 默认 `DEFAULT_MEASUREMENTS`，可改 |
| 款式参数 | `pattern.params` | 切换 Block 时 `resetParams` |
| 面料 | `pattern.fabricId` | 映射到 `DEFAULT_FABRICS` |
| 缝份 | `seamAllowance`, `showSeamAllowance` | 仅影响预览，不回写 Block |
| 生成裁片 | `pieces` 与服装 `editablePieces` | 参数化派生或持久化手工编辑裁片 |

### 2.3 数据库与可靠任务

- `User`、`SMSChallenge`、`RateBucket`：手机号账号、一次性验证码摘要、数据库频控。
- `Plan`、`Order`、`Subscription`：商品配置、订单快照、有效期；不将支付成功等同于自动续费签约。
- `CreditGrant`、`CreditLedger`、`PaymentEvent`：额度批次、预占/结算/释放流水、幂等支付事件。
- `Project`、`ProjectVersion`：云项目与最近 20 版快照，更新必须匹配 `expected_revision`。
- `Asset`、`Job`、`ModelCall`、`Outbox`：私有图片、任务、供应商费用与事务发件箱。
- `PromptVersion`、`AuditLog`：提示词快照与关键业务操作审计。

业务迁移由 Django 管理；`initialize_service` 创建 LangGraph PostgreSQL 检查点表、角色及未上架示例套餐。正式环境不允许 SQLite，测试环境才可用。

同一账户的额度和订单写操作首先锁住用户行；任务和 Outbox 同事务创建。投递采用至少一次语义，Worker 用 PostgreSQL advisory lock 防止同一任务并发推进，最终保存与扣费按任务 ID 幂等。等待人工确认时释放 Worker，确认后通过检查点恢复；超时、取消、最终失败释放预占额度。Redis 不是账务真相来源。

### 2.4 图片 AI 与 Node 协议

```text
上传已授权图片 + 人体尺寸 + 面料
  → 千问视觉 API → Pydantic / JSON Schema → 模板生成及几何预检
  → LangGraph interrupt → 用户确认或修改参数
  → Command(resume=...) → Node 固定程序 → 项目 / SVG / 校验报告
  → 私有文件保存 + 项目版本 + 额度结算 → Vue 本地编辑
```

`D:\SnapBlock-Backend\apps\pattern-engine` 的 `--catalog` 输出模板、面料及版本化请求 Schema；Python 与 Node 共用此契约。协议单位为 cm，禁止未知字段、重复模板、超范围参数；输入 128KB、输出 4MB、调用超时 25 秒，Node 堆限制 256MB。模型只能选择白名单模板和参数，不能执行脚本。项目保存协议、模板、引擎和提示词版本及确认参数。

目前检查几何、泳裤裆边、左右杯及里布配对；不能声称已覆盖全部抽褶、松量、工艺或穿着合体性。真实模型评测与制版师试样验收仍是上线门槛。

### 2.5 HTTP 接口

- `/api/auth/session/`、`sms/`、`login/`、`logout/`：Session 与验证码；匿名登录也要求 CSRF。
- `/api/plans/`、`orders/`、`orders/{id}/reconcile/`：套餐、下单、主动查单。
- `/api/projects/`、`projects/{id}/versions/`：云项目及历史版本。
- `/api/assets/`、`assets/{id}/`：图片列表、上传、私有读取、删除。
- `/api/jobs/`、`jobs/{id}/confirm/`、`jobs/{id}/cancel/`：生成、确认与取消。
- `/api/payments/{wechat|alipay}/notify/`：验签回调，核对商户、订单、金额及币种。
- `/admin/`：强制 TOTP 的内部后台；运营、客服、财务分权。

图片删除采用 tombstone，先禁止读取并取消任务，再由 Beat 调度、Worker 清理文件与检查点；云项目需单独删除。首次上传后即使任务创建失败，也能从图片列表删除参考图。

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
D:\SnapBlock（前端 workspace）
├── apps/web
│   ├── @snapblock/blocks (workspace)
│   └── @snapblock/core (workspace)
└── packages/blocks
    └── @snapblock/core (workspace)

D:\SnapBlock-Backend（独立 workspace）
└── apps/pattern-engine
```

前端命令（在 `D:\SnapBlock` 执行）：

| 命令 | 行为 |
|------|------|
| `pnpm dev` | 仅启动 `@snapblock/web` |
| `pnpm test` | 仅 `@snapblock/core` Vitest |
| `pnpm build` | 递归构建前端工作区中带 `build` 脚本的包，不包含后端引擎 |
| `pnpm type-check` | 前端工作区 `tsc --noEmit` / `vue-tsc` |

前端 TypeScript 基线配置：`tsconfig.base.json`（`strict`、ES2022、ESM）。

后端命令（在 `D:\SnapBlock-Backend` 执行；Node.js ≥ 22.9、pnpm 10.33.0）：

| 命令 | 行为 |
|------|------|
| `pnpm install --frozen-lockfile` | 首次安装独立 workspace 的引擎依赖 |
| `pnpm build` | 构建 `apps/pattern-engine` |
| `pnpm test` | 测试引擎 |
| `pnpm type-check` | 检查引擎 JavaScript |

引擎构建默认直接读取平级 `../SnapBlock/packages/core/src` 与 `../SnapBlock/packages/blocks/src`，不把前端包纳入后端 workspace。可在后端根 `.env` 配置 `SNAPBLOCK_FRONTEND_DIR` 覆盖前端目录；相对路径从后端仓库根计算。Docker Compose 同样通过该变量提供额外的 `frontend` 构建上下文。构建后引擎运行不依赖前端源码；共享算法的许可证与公开范围仍待决定。

Python 的 `uv --project apps/backend` 相关命令及本地启动命令 `uv run --project apps/backend --env-file .env python apps/backend/manage.py runserver 127.0.0.1:8000` 均在 `D:\SnapBlock-Backend` 执行；前端另开终端在 `D:\SnapBlock` 执行 `pnpm dev`，Vite 代理至 8000 的配置不变。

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

客户端测试在 `D:\SnapBlock` 执行；下表的 `pattern-engine`、`backend` 与 PostgreSQL / Redis 集成测试在 `D:\SnapBlock-Backend` 执行。

| 范围 | 方式 | 覆盖 |
|------|------|------|
| `core` 拉伸引擎 | Vitest 单元测试 | `targetGirth`、`cutGirth`、`bodyToCutWidth` |
| `blocks` | 暂无 | 可对固定 measurements 快照顶点 |
| `web` | TypeScript / Vite + 浏览器验证 | 本地编辑与云工作台入口 |
| `pattern-engine` | Node test runner | 模板真实生成、协议拒绝、几何与配对边 |
| `backend` | pytest / pytest-django | CSRF、越权、支付签名、幂等、退款、费用预算、失败补偿 |
| PostgreSQL / Redis | 隔离集成测试 | 并发额度、支付重复回调、实际投递、持久检查点恢复与清理 |

`D:\SnapBlock-Backend\.github\workflows\verify.yml` 测试 Python 和引擎；`D:\SnapBlock\.github\workflows\verify.yml` 仅测试和构建客户端。

算法包保持纯函数，是测试投入性价比最高的层级。

---

## 7. 安全与性能（当前）

- **认证**：Web Session、CSRF、生产 Secure/HttpOnly Cookie；后台 TOTP；所有云对象检查 owner。
- **数据**：仅主动使用云功能时上传图片/尺寸；重新编码图片以去除 EXIF。密钥仅在服务器，图片默认不用于训练。
- **账务**：回调验签、订单快照和数据库唯一约束；退款及补偿走业务服务，流水只读。
- **成本与资源**：每任务调用次数、估算预算和恢复次数有上限；未知供应商费用保留估算，不视作免费调用；容器设置内存/CPU/PID 限制。
- **计算量**：Block 仅生成少量多边形，单次 `generate` 在毫秒级；主线程足够。
- **若裁片/顶点数量大增**：可考虑 Web Worker 调用 `generate`，或 WASM 编译 `core`。

---

## 8. 版本能力矩阵

| 能力 | 0.1 现状 | 备注 |
|------|----------|------|
| 参数化打版 | ✅ | 本地同步 |
| 双线品类 UI | ✅ | swim / yoga |
| 缝份预览 | ✅ | 简化 offset |
| 裁片导出 | 已实现 | 当前服装客户端 DXF，毫米 1:1；编码依赖仅在 web，平台层负责下载/保存；非完整 AAMA/ASTM 交换 |
| 项目保存 | ✅ | 本地工作区 + 可选云项目版本 |
| 后端 API | ✅ | Django / DRF，需单独部署 |
| 数据库 | ✅ | PostgreSQL；SQLite 仅供测试 |
| 用户账号 | ✅ | 手机验证码，真实短信需配置 |
| 图片 AI | 试样链路 | 两类模板；真实模型及专业验收待完成 |
| 支付订阅 | 商业链路 | 手动续费；真实商户联调待完成 |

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

后端部署配置均已迁至 `D:\SnapBlock-Backend` 的相同相对路径：`deploy/`、`compose.yaml`、`compose.production.yaml`、`.env.example`、`.env.smoke`。后端配置以该仓库文件为准，跨仓启动命令见 `D:\SnapBlock\README.md`；新增协议、数据模型及 API 时同步更新本文。历史算法示意不替代当前源码与测试；不要用技术链路通过代替真实制版质量验收。
