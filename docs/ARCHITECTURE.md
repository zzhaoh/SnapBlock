# SnapBlock 客户端架构

本文描述本仓库内的 Web 应用、桌面壳、打版算法、状态管理和文件输出。安装、开发启动、构建及静态发布步骤见 [README](../README.md)。

## 1. 工作区与依赖

```text
apps/web ──> packages/blocks ──> packages/core
   ├──────────────────────────> packages/core
   └───────> packages/platform
                       ▲
apps/desktop ──────────┘
   └── 加载 apps/web 的同一套界面
```

| 模块 | 职责 | 不应承担 |
|------|------|----------|
| `packages/core` | 领域类型、CAD 文档与命令、几何运算、松量、缝份、校验 | Vue 状态、DOM、文件对话框 |
| `packages/blocks` | 参数化版型实现及 `ALL_BLOCKS` 注册表 | 画布渲染、项目存储 |
| `packages/platform` | 工作区存取、项目文件、DXF 导出等平台契约与浏览器实现 | 修改裁片算法 |
| `apps/web` | Vue 3/Pinia 状态、Konva 编辑界面、路由及 DXF 编码 | 直接绑定桌面文件接口 |
| `apps/desktop` | Tauri 2 容器与原生文件适配 | 复制维护另一套编辑界面 |

全部工作区依赖位于本仓库，使用 `workspace:*` 关联，不要求固定的磁盘目录名。应保留完整 workspace，不能只复制 `apps/web`。

## 2. 启动与本地数据流

[Web 启动入口](../apps/web/src/main.ts) 根据运行环境选择浏览器或桌面平台，初始化 Pinia 并加载本地工作区，再挂载路由和界面。

```text
本地项目 / 人体尺寸 / 款式参数 / 面料
    → project 与 pattern store
    → BlockDefinition.generate()
    → PatternPiece[]
    → CadEngine 编辑文档与命令历史
    → buildPatternRenderBundle()
    → Konva 画布与校验提示

编辑后的项目 → 平台工作区 / 项目 JSON
可见裁片与草稿 → DXF 编码 → 平台文件导出
```

- `project` store 管理项目集合、活动项目及服装，项目内多件服装共享人体尺寸。
- `pattern` store 连接参数生成、手工编辑、选区、捕捉与显示状态；裁片与草稿编辑通过 `CadEngine` 更新。
- 参数化裁片与手工编辑结果必须区分，不能把重算版型等同于无损修改已编辑裁片。
- 命令历史支持撤销/重做；拖拽事务把连续移动合并为一次编辑。运行时撤销历史不能当作持久版本备份。
- `buildPatternRenderBundle` 复用一次缝份计算来构造裁片视图与 CAD 渲染数据，避免两条管线生成不同毛样。

### 页面职责

| 页面/组件 | 职责 |
|-----------|------|
| `ProjectListView` | 本地项目入口、创建及项目文件操作 |
| `EditorView` | 当前项目与服装编辑、工具面板、导出流程 |
| `ParamPanel` / `BlockSelector` | 尺寸、面料、款式与版型选择 |
| `PatternCanvas` | 选择、拖拽、曲线与草稿编辑、缩放和捕捉反馈 |
| `CloudView` | 可选联网扩展的客户端界面，与本地编辑路由分离 |

首页 `/` 和编辑页 `/project/:id` 的本地流程不需要进入可选页面。新增联网交互不应阻塞本地工作区的初始化、编辑或导出。

## 3. 领域模型

类型定义位于 [core/types.ts](../packages/core/src/types.ts)。

| 类型 | 内容 |
|------|------|
| `Point2D` | 二维坐标，内部长度单位为 cm |
| `BodyMeasurements` | 身高、胸腰臀围等人体净尺寸 |
| `FabricPreset` / `EasePolicy` | 面料拉伸记录与负/正/无松量策略 |
| `PathVertex` | 锚点、出边模式、控制柄、圆弧 bulge、结构点绑定 |
| `PatternPiece` | 闭合裁片、名称、结构点、布纹角和逐边缝份 |
| `GarmentItem` | 版型、独立参数/面料、可编辑裁片和草稿 |
| `Project` | 项目名称、共享人体尺寸、多件服装及时间信息 |
| `BlockDefinition` | 版型标识、分类、参数表和生成函数 |

`BlockDefinition.generate(measurements, params, fabric)` 返回 `PatternPiece[]`。`paramSchema` 与 `MEASUREMENT_FIELDS` 提供表单元数据；字段范围不是专业版型已验证的证明。

画布使用 Y 轴向下的坐标系。文件导出负责单位和坐标系转换，不能让显示缩放改变真实纸样尺寸。

## 4. 松量与参数化版型

计算以 [stretch/engine.ts](../packages/core/src/stretch/engine.ts) 为准：

| 函数 | 当前行为 |
|------|----------|
| `applyEase` | 负松量：`B × (1-r)`；正松量：优先加 `absoluteCm`，否则加 `B × r`；无松量：保留 B |
| `bodyToCutWidth` | 先应用松量，默认返回半围；`half=false` 返回全围 |
| `bodyToCutLength` | 当前保留输入长度，不按最大纵向拉伸率再次缩短 |
| `cutGirth` | 使用显式穿着伸长量 e，计算 `target / (1+e)` |

`stretchWidth=0.75` 表示材料可拉到原长的 175%，不是“裁片尺寸除以 0.75”。面料最大拉伸能力与穿着松量不同，不得在已应用负松量后再次按最大拉伸能力缩版。

版型实现在 `packages/blocks/src/swim/` 和 `yoga/`，通过 [ALL_BLOCKS](../packages/blocks/src/index.ts) 注册。新增版型应保持稳定 ID、参数默认值和 schema 一致，并验证生成几何、材料假设与适用结构。

## 5. 曲线、缝份与校验

### 曲线保形

[geometry/path.ts](../packages/core/src/geometry/path.ts) 支持直线、二次/三次 Bezier、圆弧和样条。插点、切割、草稿拼接/转裁片需维护分段几何、控制柄及原边属性，不能只插入锚点后重新拟合整条曲线。

结构点和裁片变换由 `draft/` 模块处理。移动、镜像、旋转和缩放时需同步控制柄及相关属性。

### 缝份轮廓

[seams/offset-path.ts](../packages/core/src/seams/offset-path.ts) 的计算链为：

1. 校验净样几何，对曲线受控自适应采样，默认容差 `0.005 cm`（`0.05 mm`）。
2. 将原始边的缝份宽度映射到该边各采样段；优先级是单边覆盖、裁片默认、全局默认。
3. 建立向外的缝份带，在凸角使用有限 miter 或 bevel 连接。
4. 用 `polygon-clipping` 合并净样区域与缝份带，消除重叠回环。
5. 只接受单一、无孔、无自交的闭合轮廓，不能静默挑选最大区域或填掉孔洞。

净样顶点与控制柄不因毛样生成而被改写。零缝份仍校验净样；采样点数和递归深度有上限，超过可计算精度会返回错误，而不是静默降低精度。

成功结果使用有界内容缓存，缓存读写隔离点数组；顶点、控制柄或缝份值变化后重新计算。

### 拓扑与显示边界

[geometry/intersections.ts](../packages/core/src/geometry/intersections.ts) 使用稳健方向判定检查线段交叉，也检查同一原始曲线和原始相邻边之间的额外交叉。对接近采样误差的片段继续细分，无法可靠确认时保守拒绝；这不是任意病态曲线的精确解析求交保证。

[validation/piece-validation.ts](../packages/core/src/validation/piece-validation.ts) 检查顶点数、退化边、面积、净样自交和毛样拓扑。无效毛样不绘制，也不以净样替代；仅毛样视图仍显示红色净样供修复。「尺寸 / 校验」展示问题和测量结果。

逐边弧长、周长、面积和包围盒不等于装配后的胸腰臀围，也不代表配缝、弹力带倍率或试衣已经通过。

## 6. 本地工作区与文件

平台契约使 UI 通过统一入口执行工作区存取与文件操作。浏览器和桌面 WebView 当前都使用 localStorage 保存工作区；桌面适配位于 [apps/desktop/src/platform.ts](../apps/desktop/src/platform.ts)，项目文件与 DXF 的打开/保存使用原生文件对话框。桌面工作区改为应用目录文件存储仍是待办，不是当前实现。

- `.snapblock.json` 保存可继续编辑的项目；导入需通过客户端格式检查，不能将任意 JSON 当作项目。
- 本地存储受浏览器配置、站点来源和应用实例影响，清除站点数据会影响本地项目。
- 工作区自动保存不能代替备份，推荐定期导出项目文件。
- 桌面权限与文件访问交给平台适配，算法包不读取文件系统。

### DXF

[apps/web/src/lib/dxf.ts](../apps/web/src/lib/dxf.ts) 接收可见裁片、草稿及导出选项，在客户端编码 DXF，再交给平台下载或保存。

- 格式：AC1021，毫米；内部 cm 坐标乘 10，Y 轴翻转，圆弧 bulge 同时反号。
- L14 为净样，L1 为毛样，L7 为布纹，L15 为名称；草稿按内部图层映射输出。
- 名称默认导出，布纹默认不导出；对话框选项不修改画布显示。文字高度按当前画布比例换算，几何仍为 1:1。
- 圆弧保留圆弧段，Bezier/样条按 `0.01 cm` 弦差容限折线化；毛样复用与画布相同的缝份算法。
- 含毛样导出遇到无效轮廓会整体失败并提示裁片，不能悄悄漏片；失败后保留对话框供修复重试。
- 当前是通用 DXF 导出，不是完整 AAMA/ASTM 生产交换，也不是 DXF 导入实现。

## 7. 开发、构建与验证

根 [pnpm-workspace.yaml](../pnpm-workspace.yaml) 包含 `apps/*` 和 `packages/*`。TypeScript 使用严格检查、ESM 和 ES2022 基线。

- Vite 将工作区包指向源码，开发热更新无需预构建。
- 工作区包的声明入口指向 `dist`，生产构建应先生成依赖的声明；推荐 `pnpm --filter @snapblock/web... -r build`。
- `pnpm build:web` 只构建 Web，不能代替首次完整依赖构建。
- 根 `pnpm build` 也会执行 Tauri 打包；只需 Web 时不要使用它来替代上述过滤构建。
- `pnpm type-check` 放在完整 Web 构建之后执行。
- 桌面配置自动启动/构建共用 Web，另外需要 Rust 与目标操作系统的 Tauri 开发环境。

| 检查范围 | 命令/方式 |
|----------|----------|
| core 与 platform | `pnpm test` |
| Web 状态与 DXF | `pnpm --filter @snapblock/web test` |
| Web 及依赖构建 | `pnpm --filter @snapblock/web... -r build` |
| 全工作区类型检查 | `pnpm type-check` |
| 用户交互 | 浏览器实测新建、编辑、保存恢复、撤销重做和导出错误路径 |

[客户端 CI](../.github/workflows/verify.yml) 使用 Node.js 22、pnpm 10.33.0，从冻结锁文件安装后执行测试和完整 Web 构建。自动化几何测试不能替代浏览器操作验证，也不能替代目标 CAD 和实物试样验收。

## 8. 扩展边界

- **放码**：基码、尺码表和档差规则产生各尺码裁片，不等同于等比缩放。
- **排料**：接收已确定尺码的裁片，处理布幅、份数、布纹限制和利用率；当前画布排布不是自动排料。
- **工艺**：配缝、刀口、弹力带和裁片数量等应建立显式语义，不能仅靠图层名声称完成。
- **智能辅助**：客户端可以收集输入、展示候选结果并由用户确认；不能把可选联网能力当作本地编辑的前置条件。

当前尚未交付完整放码、自动排料、配缝/刀口工作流、DXF 导入及 PDF 分幅打印。新增功能应先明确输入、状态与校验边界，再扩展现有模块，避免复制几何和导出逻辑。

## 9. 源码阅读顺序

1. [领域类型](../packages/core/src/types.ts) 与 [松量计算](../packages/core/src/stretch/engine.ts)。
2. [版型注册](../packages/blocks/src/index.ts) 与对应款式实现。
3. [项目状态](../apps/web/src/stores/project.ts)、[编辑状态](../apps/web/src/stores/pattern.ts)。
4. [CAD 引擎目录](../packages/core/src/cad/) 与 [画布组件](../apps/web/src/components/PatternCanvas.vue)。
5. [平台入口](../packages/platform/src/index.ts)、[DXF 编码](../apps/web/src/lib/dxf.ts) 及相应测试。

功能与命令变动时同步更新 README 和本文，区分“已实现”“可选扩展”和“规划”，不以过期路线图代替当前代码状态。

## 10. AI JSON 与独立 HTTP 后端

SnapBlock-Backend 不再打包或调用本仓库的 TypeScript 引擎。前端从 HTTP 接收 specification，由 apps/web/src/lib/pattern-engine 在浏览器调用 core/blocks 检查并生成 SVG/可编辑 Project。确认前必须通过本地几何校验；失败可通过 revise 接口反馈给模型。后端只验证共享 JSON 协议、权限和业务状态，保存原始确认 JSON。

共享协议唯一源为独立 SnapBlock-Shared 仓库，只维护语言无关数据。前后端各自维护版本配置和接入工具：本前端由 protocol.lock.json 锁定版本与 SHA-256，scripts/sync-protocol.mjs 自动获取 apps/web/src/contracts/catalog.json；后端由自己的 Go 工具获取并嵌入同版协议。缓存随各自仓库提交，CI 和 Docker 校验版本与内容，不共享源码目录或运行进程。Vite 与生产 Nginx 仅用 HTTP 转发 /api/、/admin/，构建不 checkout 后端或公共库源码。详见 [协议管理](PROTOCOL.md)。
