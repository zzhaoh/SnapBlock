# 绘图模块开发计划

泳装 / 瑜伽 **平面打版、裁片编辑、工艺语义与生产导出** 的开发路线图。当前 **优先执行** 本模块。

图例：✅ 已有 · 🟡 部分有 · ❌ 没有

---

## 1. 模块范围

**包含**

- 人体尺寸、松量、面料与参数化 Block 生成
- 裁片几何、曲线编辑、结构点与公式层
- 画布交互（选择、捕捉、图层、精度输入）
- 缝份、布纹、刀口、缝合对条
- 几何校验与尺寸报告
- 打版成果导出（AAMA DXF / PDF / SVG、裁片清单）

**不包含**（见 sibling 计划）

- 自动排料、放码叠图 → [排版放料模块](./LAYOUT_NESTING.md)
- AI 出板 / 预览图 → [AI 模块](./AI.md)
- 用户账号、云端协作 → [基础设施服务](./INFRASTRUCTURE.md)

**打版流水线（本模块段）**

```text
人体尺寸 / 松量 / 面料（含泳装负松量、弹性边）
    ↓
基型 / Block（公式 DAG + 命名结构点）
    ↓
构造线 / 净样编辑（Draw → Detail 语义）
    ↓
裁片编辑（曲线、对称、分割、边上取点）
    ↓
工艺（分段缝份、刀口、布纹、对条）
    ↓
校验（尺寸、弧长、自交、泳装容差）
    ↓
导出（AAMA 图层 + BLOCK / PDF / 裁片清单）
```

**引擎优先级**

```text
CadEngine 统一建模 → AAMA 图层语义 → 公式结构点 → 曲线级 offset → 对条/刀口 → 校验 → 导出
```

---

## 2. 竞品与开源调研摘要

> 调研对象：工业打版（Gerber AccuMark / Lectra Modaris / Optitex）、开源打版（Seamly2D / FreeSewing）、通用 2D CAD（AutoCAD / LibreCAD / QCAD）。  
> SnapBlock 内核已参考 **LibreCAD** 的 `RS_Graphic`、`RS_Snap`、`RS_Layer`、`RS_Undo` 分层（见 `packages/core/src/cad/`），但 UI 尚未接入。

### 2.1 能力矩阵（绘图相关）

| 能力域 | Gerber / Optitex / Lectra | Seamly2D | FreeSewing | AutoCAD / LibreCAD | SnapBlock 0.1 |
|--------|---------------------------|----------|------------|--------------------|---------------|
| 参数化 / 公式驱动 | 规则放码、Grade Rules | ✅ 全公式 Draw 模式 | ✅ Patterns-as-Code | ❌ | 🟡 Block 写死 TS |
| 构造线 vs 裁片边界 | ✅ 分层语义 | ✅ Draw / Detail 分离 | — | ✅ 图层 + 块 | 🟡 仅裁片 path |
| 分段 / 不等距缝份 | ✅ Even / Uneven seam | 🟡 有限 | — | Offset 命令 | ❌ 全局一个值 |
| 净样 / 毛样 /  sew line | ✅ 可切换、可分级 | ✅ Detail 模式 | — | 多图层 | 🟡 双线预览 |
| 刀口类型 | ✅ V / Slit / T / U 等 | ✅ 可配尺寸 | — | 需手动画 | ❌ |
| 缝合对条 / Walk seam | ✅ 核心工作流 | 🟡 手动比对 | — | 测量 | ❌ |
| 镜像 / 对称 | ✅ Mirror line | ✅ 公式点 | — | Mirror 命令 | 🟡 函数有，无 UI |
| 曲线编辑 | 工业样条 | Bezier + 0.551915 柄长公式 | SVG 路径 | Spline / PEdit | ✅ 多模式 |
| 边上取点 / 点在线弧上 | ✅ | ✅ Point-on-spline | — | Divide / Measure | ❌ |
| 捕捉体系 | 丰富 | 端点 / 交点等 | — | OSNAP 10+ 模式 | 🟡 内核 7 种，UI 开关 |
| 动态输入 / 极轴追踪 | ✅ | Property Editor | — | Dynamic Input / F8 | ❌ |
| Trim / Extend / Fillet | ✅ | 有限 | — | ✅ 标配 | ❌ |
| 图层 / 块（BLOCK） | ✅ 生产数据模型 | ✅ | — | ✅ Layer + Block | 🟡 内核有，UI 无 |
| AAMA / ASTM DXF | ✅ 出厂标准 | ✅ 导出 | PDF | 需手排图层 | ❌ |
| 泳装负松量 / 弹性边 | ✅ 面料库 + 模拟 | 公式层 | 拉伸预设 | — | 🟡 围度级 stretch |
| 自交 / 质量校验 | ✅ Q-zone 等 | 社区讨论 | — | AUDIT | ❌ |

### 2.2 可向开源借鉴的设计（不直接拷贝 GPL 代码）

| 来源 | 可借鉴点 | SnapBlock 对应 |
|------|----------|----------------|
| **LibreCAD** | 实体-图层-块分离；捕捉优先级；命令栈 undo；Property Editor | `cad/document`, `cad/snap`, `cad/commands` → 接 UI |
| **Seamly2D** | Draw（构造）/ Detail（裁片）双阶段；点名 A1/B1 规范；公式 DAG；Detail 内 grain/notch/label | `draft/` + 新 `Detail` 工作流 |
| **FreeSewing** | Pattern-as-code、part 组合、measurement 驱动重算 | `blocks/` 注册表 + 公式引擎 v0 |
| **AAMA / ASTM D6673** | 固定图层号：1 边界、4 刀口、7 布纹、13 钻孔、14 净样/ sew line | `cad/layer` 增加 **AAMA 映射层** |
| **Gerber Define Seam** | 逐边 / 逐点缝份；角点 seam extension；Even/Uneven | `seams/allowance` 数据模型 |

### 2.3 泳装 / 瑜伽品类专项差距

工业泳装打版与普通针织服差异在于 **负松量按部位与面料实测驱动**，而非单一 stretch 比例：

| 专项 | 行业做法 | SnapBlock 差距 |
|------|----------|----------------|
| 围度负松量 | 按 stretch test 定 10–30% | 🟡 `bodyToCutWidth` 有，无 UI 工作流 |
| 弹性边（领 / 脚口） | 弹性带比布边短 10–25% | ❌ 未建模 |
| 里布 / 面布 | 里布缩量（如 ×0.92）可配 | 🟡 比基尼写死系数 |
| 对条容差 | 袖笼等 ±2–5 mm | ❌ |
| 压档 / 浪高联动 | 结构点公式联动 | 🟡 款式参数有，无公式层 |
| 布纹 / 斜裁 | 经向锁定、禁止斜丝 | 🟡 仅显示角度 |

---

## 3. 差距总览：SnapBlock vs 市场

### 3.1 相对工业打版软件（Gerber / Optitex / Lectra）

**缺**

- 分段 / 不等距缝份、角点 seam extension
- 缝合边配对与 walk seam 弧长报告
- 多种刀口类型及沿边参数化
- 净样（Layer 14）/ 毛样（Layer 1）/ 内部线（Layer 8）生产语义分离
- AAMA BLOCK 级导出与工厂验收
- 样衣返修 diff、规则引擎（Q-zone 类）

**不必近期对标**

- 3D 拟合 / 张力图（Optitex）、自动放码、自动排料、裁床直连

### 3.2 相对 Seamly2D / FreeSewing（开源打版）

**缺**

- 全公式 Draw 模式与测量文件驱动重算
- Draw → Detail 工作流（构造线不算进裁片 until 确认）
- Property Editor（选中即改公式 / 名称 / 线型）
- Point-on-curve / Point-on-spline 参数化取点
- Bezier 控制柄长度随边长比例（≈ 0.551915 × 边长）的公式约束

**已有优势**

- Web / 桌面一体、即时 Block 预览、泳装 stretch 引擎
- 画布内直接拖曲线（Seamly 偏公式录入）

### 3.3 相对 AutoCAD / LibreCAD（通用 CAD）

**缺**

- 捕捉模式面板（端点 / 中点 / 垂足 / 切点 / 交点 / 最近点 / 网格）
- 正交 F8、极轴追踪
- 动态输入（光标旁输长度 / 角度）
- Trim / Extend / Offset / Mirror / Rotate 命令化工具
- 标准尺寸标注实体（DIM），非临时文字
- 属性面板、命令行
- 块（BLOCK）插入与复用

**不必照搬**

- DWG、UCS、三维、填充图案库、Paper Space

### 3.4 架构层差距（影响上述功能落地）

| 问题 | 影响 |
|------|------|
| PatternCanvas 与 CadEngine 双轨 | 图层、刀口、undo、导出无法单一数据源 |
| 缝份 offset 基于 flatten 折线 | 弧边泳装片毛样失真 |
| 内部图层 id 与 AAMA 图层号未映射 | DXF 导出需重写 |
| store 级 undo vs command 栈 | 无法做局部命令撤销 / 协作 OT 扩展 |

---

## 4. 路线图进度

| 阶段 | 状态 | 说明 |
|------|------|------|
| W1 人体尺寸 + 松量 + StructurePoint | ✅ 核心已交付 | 见 §11 |
| W1.5 CadEngine 统一 + AAMA 图层映射 | ✅ 核心已交付 | 见 §4.1、§10 |
| W2 结构点 UI + 镜像 / 对称 | ✅ 核心已交付 | 对称轴 L6、顶点转结构点 |
| W2–W3 旋转 / 缩放 + 捕捉 / 追踪 UI | ✅ 核心已交付 | 捕捉面板、网格标尺、裁片旋转缩放 |
| W3 曲线级 offset + 分段缝份 | ✅ 核心已交付 | 曲线 offset、逐边 Even、净/毛样切换 |
| W3–W4 自交检测 + 尺寸 / 围度报告 | ✅ 核心已交付 | 校验引擎 + 尺寸/校验侧栏 + 画布告警 |
| W4 泳装弹性边 + stretch test UI | ⏸ backlog | 恢复绘图 P0 时再做 |
| W5–W6 对条 / 刀口 / Walk seam | ⏸ backlog | |
| W9 AAMA DXF / PDF 导出 | ⏸ backlog | |
| … | | 见 §9 完整周计划 |

> **2025-09 策略**：W3–W4 完成后 **暂停** 绘图模块后续 P0；优先 [基础设施](./INFRASTRUCTURE.md) + [AI](./AI.md)。本文档保留清单与验收标准，恢复开发时从 W4 继续。

### W1 已落地

- `BodyMeasurements` 扩展；`MEASUREMENT_FIELDS` 供 UI
- `EasePolicy` / `resolveEasePolicy` / `applyEase`
- `StructurePoint` + `PathVertex.structurePointId`；`draft/structure.ts`
- 比基尼下装结构点绑定；参数面板分组
- 画布：曲线编辑、精度输入、捕捉开关、剪裁、撤回重做、全局缝份预览

### W1.5 已落地

- `CadEngine` 为裁片几何唯一数据源（`pattern` store 经 `cadEngine` 读写）
- 统一 undo/redo：删除 store 级 `historyPast`/`historyFuture` 运行时栈，改 command 栈 + 拖拽事务
- `beginTransaction` / `commitTransaction`：拖拽合并为一条 undo（`PatternCanvas` mouseup 提交）
- `insertVertexForDrag`：边上插点 + 拖拽不再产生双 undo
- `buildPatternRenderBundle` → `piecesWithSeam` / `cadRenderLayers` 统一渲染数据入口
- **Draw 层**：手动画线/矩形/圆、端点捕捉、多段合并转裁片、辅助线曲线编辑
- `draft-path.ts` / `draft-to-piece.ts` / `draft-smoke.test.ts`
- AAMA 图层映射（`aama.ts`）；默认 7 层含刀口（L4）、钻孔（L13）
- `createReplaceAllPiecesCommand`：离散编辑（曲线模式切换、剪裁等）经 command 栈

### W2 已落地

- 结构点画布可视化（菱形 + 标签）；拖拽同步绑定顶点
- `StructurePointsPanel`：列表、锁定/解锁、**顶点 → 结构点**
- `mirrorPatternPiece` / `mirrorPatternPieceAcrossLine` + 工具栏「镜像」
- **对称轴**工具（AAMA L6 图层，红色虚线）；选中轴线后镜像裁片
- `promoteVertexToStructurePoint`：任意裁片顶点可命名升级为结构点

### W2–W3 已落地

- **捕捉模式面板**（F10）：端点 / 中点 / 圆心 / 最近点 / 交点 / 正交 / 网格，可调网格间距
- **网格 + 标尺**（F7）：cm 网格线、顶部/左侧刻度尺，可开关
- **正交追踪**（F11 部分）：绘制辅助线、拖拽顶点时沿起点/顶点约束水平/垂直
- **裁片旋转 / 缩放**（C7）：侧栏输入角度/倍率，快捷 ±90°、90%/110%
- `rotatePatternPiece` / `scalePatternPiece`（含控制柄、结构点、布纹角）

### W3 已落地

- **曲线级 offset**（C13）：`offsetPathVertices` / `offsetPieceSeamOutline`，贝塞尔边采样 + miter/bevel 转角
- **逐边 Even 缝份**（E2）：`edgeSeamAllowances` / `defaultSeamAllowance`，侧栏「缝份」面板可设全局、片默认、单边
- **净样 / 毛样 / 双线**（E1）：`seamLineView` 切换 L14 净样、L1 毛样、双线叠加

**W1.5 后续**：`PatternCanvas` 仍本地组装 Konva path；CAD render 层已支持 `seamLineView`。

### W3–W4 已落地

- **自交 / 闭合校验**（C15）：`validatePatternPiece` — 顶点数、退化边、零面积、净样自交、毛样自交（warning）
- **尺寸 / 围度报告**（G1, C12）：`buildPieceMeasurementReport` — 周长、面积、包围盒、逐边弧长
- **「尺寸 / 校验」侧栏**：全片汇总 + 逐片卡片 + 选中片逐边表
- **画布告警**：无效裁片红框 + ⚠ 标签；缝份自交 ! 标签

---

## 5. 功能清单

### A. 人体与号型（输入层）

| ID | 功能 | 说明 | 优先级 | 现状 |
|----|------|------|--------|------|
| A1 | 人体净尺寸录入 | 胸/腰/臀/肩宽/袖长/裤长等 | P0 | 🟡 已扩展，UI 待完善 |
| A2 | 号型体系 | 国标号型、品牌尺码表 | P1 | ❌ |
| A3 | 尺寸模板 / 客户档案 | 多人体、历史尺寸 | P1 | ❌ |
| A4 | 部位定义与测量规则 | 与国标 / SeamlyMe 测量点对齐 | P2 | ❌ |
| A5 | 松量策略 | 正松量 / 负松量（针织） | P0 | 🟡 策略已有，全块覆盖待做 |
| A6 | 面料性能 | 经纬拉伸、回复、厚度 | P0 | 🟡 有拉伸预设 |
| A7 | 面料 stretch test 工作流 | 录入横/纵拉伸率与回复，驱动负松量 | P0 | ❌ 泳装专项 |
| A8 | 弹性边负松量 | 领 / 脚口 / 袖窿边 10–25% 弹性带缩短 | P1 | ❌ 泳装专项 |

### B. 基型 / 母版 / 参数化生成

| ID | 功能 | 说明 | 优先级 | 现状 |
|----|------|------|--------|------|
| B1 | 版型块（Block）库 | 泳装 / 瑜伽等母版 | P0 | 🟡 少量示意块 |
| B2 | 结构点公式引擎 | 表达式引用 measurements / params | P0 | 🟡 写死在 TS |
| B3 | 构造线 | 辅助线、中线、胸围线 | P1 | 🟡 内核有图层，UI 无 |
| B4 | 款式参数 | 领深、浪高、衩深等滑条 | P0 | ✅ |
| B5 | 基型切换 | 合体 / 宽松 / 落肩 | P1 | ❌ |
| B6 | 男女童装差异 | 不同基型与公式集 | P2 | ❌ |
| B7 | 针织 vs 梭织规则 | 不同松量与曲线策略 | P0 | 🟡 偏针织 |
| B8 | Draw / Detail 双模式 | 构造阶段 vs 裁片确认（参考 Seamly） | P1 | ❌ |
| B9 | 点名规范 | A/B/C 前缀 + 自动编号，Property Editor | P1 | ❌ |
| B10 | 公式 DAG 校验 | 引用顺序、循环依赖检测 | P1 | ❌ |

### C. 几何与曲线

| ID | 功能 | 说明 | 优先级 | 现状 |
|----|------|------|--------|------|
| C1 | 折线轮廓 | 多边形裁片 | P0 | ✅ |
| C2 | 直线 / 圆弧 / 贝塞尔 / 样条 | 工业曲线表达 | P0 | ✅ |
| C3 | 结构点编辑 | 命名点、拖动、锁定 | P0 | 🟡 画布 + 侧栏 + 顶点升级 |
| C4 | 控制柄编辑 | 曲率微调 | P0 | ✅ |
| C5 | 捕捉 | 端点 / 中点 / 圆心 / 交点 / 网格 / 正交 | P0 | 🟡 面板 + 总开关 |
| C6 | 镜像 / 对称 | 左片生右片、中线对称 | P0 | ✅ 镜像 + L6 对称轴 |
| C7 | 旋转 / 平移 / 缩放 | 裁片变换 | P0 | 🟡 平移 + 旋转缩放 UI |
| C8 | 分割 / 合并裁片 | 剪裁、拼接 | P1 | 🟡 有剪裁 |
| C9 | 省道 | 收省、转移、展开 | P1 | ❌ |
| C10 | 褶皱 / 褶裥 | 褶量、展开 | P2 | ❌ |
| C11 | 圆顺 / 光顺 | 曲线平滑、曲率检查 | P1 | ❌ |
| C12 | 曲线测量 | 弧长、弦长、半径 | P0 | 🟡 精度模式 |
| C13 | 偏移（刀模级） | **曲线级** 等距缝份，miter/bevel | P0 | ✅ 曲线 offset |
| C14 | 布尔运算 | 挖空、合并区域 | P2 | ❌ |
| C15 | 自交 / 非法图形检测 | 防止坏纸样 | P0 | ✅ 净样/毛样校验 |
| C16 | 边上取点 / 点在线弧上 | 距端点弧长 t 定位（Seamly Point-on-spline） | P1 | ❌ |
| C17 | Trim / Extend | 裁线 / 延长线（LibreCAD 标配） | P2 | ❌ |
| C18 | Bezier 柄长公式 | 柄长 = 边长 × k（默认 ≈0.552）随尺寸缩放 | P1 | ❌ |

### D. 对条与工艺匹配

| ID | 功能 | 说明 | 优先级 | 现状 |
|----|------|------|--------|------|
| D1 | 缝合边配对 | 声明哪两边缝在一起 | P0 | ❌ |
| D2 | 弧长对条校验 | 袖笼↔袖山、侧缝等 | P0 | ❌ |
| D3 | 对位刀口（Notch） | 沿边距离 + 深度 + 方向 | P0 | ❌ |
| D4 | 刀口类型 | V / Slit / T / U（AAMA 4 / 80–83） | P0 | ❌ |
| D5 | 钻孔 / 定位点 | 省尖、袋位（AAMA Layer 13） | P1 | ❌ |
| D6 | 缝型标注 | 明线、包缝、绷缝 | P2 | ❌ |
| D7 | 里布 / 衬 / 辅料片 | 缩量规则可配 | P1 | 🟡 比基尼写死 0.92 |
| D8 | Walk seam 可视化 | 两配对边同步高亮 + 弧长差 | P0 | ❌ |

### E. 缝份、布纹、裁片属性

| ID | 功能 | 说明 | 优先级 | 现状 |
|----|------|------|--------|------|
| E1 | 净样 / 毛样切换 | 净缝（L14）vs 裁切（L1） | P0 | ✅ 预览级 |
| E2 | 分段缝份 | 逐边 / 逐点 Even/Uneven（Gerber） | P0 | 🟡 Even 逐边 |
| E3 | 布纹线（经向） | 方向、锁定 | P0 | 🟡 显示，未约束 |
| E4 | 裁片命名 / 编号 | 前片 A、袖片等 | P0 | ✅ |
| E5 | 裁片份数 / 对折 | 1 片裁 2、对折裁 | P1 | ❌ |
| E6 | 面料分配 | 主料 / 里料 / 辅料 | P1 | 🟡 服装级面料 |
| E7 | 允许斜丝 / 禁止斜裁 | 布纹约束规则 | P2 | ❌ |
| E8 | 角点 seam extension | 缝份角点延伸，防换净/毛样变形 | P1 | ❌ |
| E9 | 内部线 / 内洞 | AAMA L8 / L11 | P1 | ❌ |

### F. 画布交互与编辑体验

| ID | 功能 | 说明 | 优先级 | 现状 |
|----|------|------|--------|------|
| F1 | 缩放 / 平移 | 视口导航 | P0 | ✅ |
| F2 | 选择 / 多选 | 点、边、片、框选 | P0 | 🟡 单选为主 |
| F3 | 撤回 / 重做 | CadEngine 命令栈 | P0 | 🟡 store 级，未统一 |
| F4 | 精度输入 | 侧栏数值改边长 / 角 / 坐标 | P0 | ✅ |
| F5 | 图层管理 UI | 净样 / 缝份 / 构造 / 布纹 / 标注 | P0 | 🟡 内核有，UI 无 |
| F6 | 测量工具 | 任意两点距离、角度 | P1 | 🟡 精度标注 |
| F7 | 网格 / 标尺 | cm 刻度 + snap grid 可视化 | P1 | 🟡 网格 + 标尺 |
| F8 | 快捷键体系 | 工业 CAD 习惯 | P1 | 🟡 少量 |
| F9 | 参考图描图 | 导入图片半透明描轮廓 | P2 | ❌ |
| F10 | 捕捉模式面板 | OSNAP 式多模式 toggle | P0 | ✅ |
| F11 | 正交 / 极轴追踪 | F8 式水平 / 垂直约束 | P1 | 🟡 绘制/拖拽正交 |
| F12 | 动态输入 | 光标旁直接输长度 / 角度 | P1 | ❌ |
| F13 | 属性面板 | 选中实体改 layer / 名称 / 公式 | P1 | ❌ |
| F14 | 标准标注实体 | 对齐 / 线性尺寸（DIM），可导出 | P2 | ❌ |

### G. 校验与质量

| ID | 功能 | 说明 | 优先级 | 现状 |
|----|------|------|--------|------|
| G1 | 尺寸报告 | 边长 / 弧长 / 围度汇总 | P0 | ✅ 侧栏报告 |
| G2 | 对条报告 | 配对边弧长差 | P0 | ❌ |
| G3 | 面积 / 用料估算 | 粗算面料用量 | P1 | ❌ |
| G4 | 样衣返修记录 | 改点、版本 diff | P1 | ❌ |
| G5 | 规则引擎报警 | 衩过深、自交、对条超差 | P1 | ❌ |
| G6 | 泳装容差带 | 关键边 ±mm（如 ±3 mm）可配 | P1 | ❌ |
| G7 | 曲率 / 圆顺检查 | 曲率突变、尖点检测 | P2 | ❌ |

### H. 打版导出（本模块产出物）

| ID | 功能 | 说明 | 优先级 | 现状 |
|----|------|------|--------|------|
| H1 | AAMA DXF 导出 | L1 边界 / L4 刀口 / L7 布纹 / L13 钻孔 / L14 sew | P0 | ❌ |
| H2 | SVG / PDF 工艺单 | 裁片图 + 关键尺寸 | P0 | ❌ |
| H3 | 裁片清单 / BOM | 片数、面料、辅料 | P1 | ❌ |
| H4 | 导入 DXF | 外来纸样进系统 | P1 | ❌ |
| H5 | 打印 1:1 | 分幅拼大图 | P1 | ❌ |
| H6 | 每片 BLOCK | AAMA：每裁片独立 BLOCK，单位 cm，R12 DXF | P0 | ❌ |
| H7 | Turn / Curve points | AAMA L2 / L3 与边界同步 | P1 | ❌ |

> 自动排料、放码叠图归 [排版放料模块](./LAYOUT_NESTING.md)。

---

## 6. 优化项优先级（相对旧计划新增 / 上调）

| 优化项 | 理由 | 计划阶段 |
|--------|------|----------|
| CadEngine 统一 + AAMA 图层从 Day1 映射 | 避免 DXF 导出重写；对齐 Gerber/Lectra 验收 | W1.5 |
| 曲线级 offset（非 flatten） | 泳装弧边多，折线缝份失真 | W3 |
| 捕捉模式面板 + 网格可视化 | LibreCAD/AutoCAD 基础体验 | W2–W3 |
| 分段 Even/Uneven 缝份 | Gerber Define Seam 标配 | W3 |
| 刀口类型 + 沿边参数 | AAMA L4 工厂可读 | W6 |
| 净样 L14 / 毛样 L1 语义 | AAMA/ASTM 强制分层 | W3, W9 |
| 泳装 stretch test + 弹性边 ease | 品类核心，非通用 CAD 能力 | W4 |
| Walk seam 可视化 | 对条是打版 vs AutoCAD 分水岭 | W5–W6 |
| Property Editor / 动态输入 | Seamly + AutoCAD 效率关键 | W8, P1 |
| Draw/Detail 双模式 | 降低构造线污染裁片 | P1 backlog |

---

## 7. 三个月 P0 路线图（修订版）

**目标**：可编辑、可校验、**AAMA 可验收** 的泳装 / 瑜伽平面打版 MVP。

### 第 1 个月 — 内核统一与几何基础

| 周 | 交付 | 对应 ID |
|----|------|---------|
| W1 | ✅ 人体尺寸、松量、StructurePoint 数据层 | A1, A5, A6, C3 |
| W1.5 | PatternCanvas ↔ CadEngine；命令栈 undo；**内部图层 ↔ AAMA 号映射表**；默认图层渲染 | F3, F5, H1 |
| W2 | 结构点画布可视化；拖动 / 锁定；**镜像 / 对称工具**（含 Mirror line L6） | C3, C6 |
| W2–W3 | 裁片旋转 / 缩放；**捕捉模式面板**；网格 + 标尺绘制 | C7, C5, F7, F10 |
| W3 | **曲线级 offset**；分段缝份（Even）；净/毛样双线语义 | C13, E1, E2 |
| W3–W4 | 自交检测、闭合校验；**尺寸 / 围度报告面板** | C15, G1, C12 |
| W4 | 布纹锁定与校验；**stretch test UI**；里布缩量可配 | E3, A7, D7 |

**里程碑 M1**：CadEngine 唯一数据源；结构点可编辑可镜像；曲线级分段缝份；AAMA 图层语义就绪。

### 第 2 个月 — 工艺语义与公式层

| 周 | 交付 | 对应 ID |
|----|------|---------|
| W5 | `SeamPair` 模型；**Walk seam 可视化** | D1, D8 |
| W5–W6 | 弧长对条校验与报告；泳装容差 ±mm | D2, G2, G6 |
| W6 | 刀口：沿边参数 + **V / Slit 类型**（L4） | D3, D4 |
| W6–W7 | 结构点公式引擎 v0；点名规范 | B2, B9, B10 |
| W7 | 1～2 Block 改为公式 → 结构点 → 曲线 | B1, B7 |
| W8 | 规则报警；构造线工具；图层管理 UI | G5, B3, F5 |
| W8 | 钻孔点（L13）；内部线占位（L8） | D5, E9 |

**里程碑 M2**：对条 / 刀口 / 公式生成闭环；工艺校验可报警。

### 第 3 个月 — AAMA 导出与交互打磨

| 周 | 交付 | 对应 ID |
|----|------|---------|
| W9 | **AAMA DXF**：每片 BLOCK、L1/L4/L7/L13/L14、R12、cm | H1, H6 |
| W9–W10 | PDF / SVG 工艺单 | H2 |
| W10 | 净/毛样导出开关；裁片清单 | E1, H3 |
| W11 | 多选、框选；快捷键表 | F2, F8 |
| W11–W12 | 动态输入（基础）；属性面板（名称 / 缝份 / 刀口） | F12, F13 |
| W12 | 示例项目；AAMA 回归（LibreCAD 打开 + 图层检查） | — |

**里程碑 M3**：LibreCAD / 工厂工具可读的 AAMA DXF；绘图 P0 闭环。

---

## 8. 包结构演进

```text
packages/core
├── types / project
├── stretch                 # + stretch test / elastic edge ease
├── geometry                # 曲线 offset、validate、metrics、point-on-curve
├── cad                     # document / layer（含 AAMA 映射）/ snap / commands / render
├── draft                   # StructurePoint + 公式 DAG
├── seams                   # SeamPair / Notch / Allowance（even/uneven）
└── io                      # dxf-aama / pdf / svg

apps/web
├── PatternCanvas           # 消费 CadEngine.render()
├── SnapPanel / LayerPanel / PropertyPanel / ReportPanel
└── ExportDialog
```

**AAMA 图层映射（内部实现约束）**

| AAMA Layer | 含义 | SnapBlock 默认图层 |
|------------|------|-------------------|
| 1 | 裁切边界（毛样） | `layer-seam` |
| 4 | 刀口 | `layer-notch`（新增） |
| 6 | 镜像线 | `layer-construction` |
| 7 | 布纹 | `layer-grain` |
| 8 | 内部线 | `layer-construction` |
| 13 | 钻孔 | `layer-drill`（新增） |
| 14 | 净样 / sew line | `layer-net` |

---

## 9. 架构：CadEngine 统一（W1.5 前置）

**问题**：`PatternCanvas` 直连 store，与 `CadEngine` 双轨；缝份用 flatten path；undo 两套。

**W1.5 交付**

1. 编辑 → `CadEngine.runCommand()` → `render()` → Konva
2. 刀口、对条、缝份、导出均从 `CadDocument` 序列化
3. 引入 `layer-notch`、`layer-drill`；导出时映射 AAMA 号
4. 删除 store 级 pieces 快照 undo，改 command 栈

**参考实现**

- Undo：`cad/commands.ts`（已有 `createModifyEntityCommand`）
- Snap：`cad/snap.ts`（扩展 perpendicular / tangent 可放 P1）
- Render：`cad/render.ts` → 替代 PatternCanvas 内联手写 path

---

## 10. 现状摘要

**已有**

- 参数化 Block、多曲线编辑、精度数值编辑
- 弹性换算、基础缝份预览、项目内多服装
- CadEngine 内核、StructurePoint 数据层、7 种 snap（未暴露 UI）
- **CadEngine 与 pattern store 统一**；AAMA 7 层默认映射；command 栈 undo

**最大缺口（P0）**

- 曲线级 offset、分段缝份、刀口类型、Walk seam
- 结构点 UI、镜像、旋转缩放、捕捉面板
- 泳装 stretch test / 弹性边、自交与对条校验
- AAMA DXF 导出

---

## 11. P0 验收标准（修订）

1. 改人体尺寸 + 面料 stretch test 后，公式 Block 重算结构点；锁定点策略有文档。
2. 至少一对缝合边 Walk seam 显示弧长差，超 ±3 mm（可配）报警。
3. 缝份可 **逐边** 设置 Even 值；曲线 offset 无明显尖刺 / 自交。
4. 导出 AAMA DXF：每片 BLOCK；L1 闭合 polyline；L4 刀口；L7 布纹；LibreCAD 可按图层识别。
5. 画布 undo/redo 仅经 CadEngine 命令栈。
6. 比基尼 / 瑜伽裤示例可在 PDF 工艺单中打印关键尺寸。

---

## 12. P1/P2 backlog（本模块内）

- Draw / Detail 双模式（Seamly）
- 省道 / 褶裥、Trim / Extend、布尔运算
- DXF 导入、1:1 分幅打印
- Bezier 柄长公式、Point-on-spline、曲率检查
- 标准 DIM 标注实体、参考图描图
- 全品类梭织 / 童装公式库、样衣返修 diff

---

## 13. 相关文档

- [开发计划总览](../PATTERN_CAD_FEATURES.md)
- [ARCHITECTURE.md](../ARCHITECTURE.md)
- 外部参考：[Seamly2D Wiki](https://wiki.seamly.io/wiki/Main_Page)、[AAMA Layer Convention](https://support.romans-cad.com/support/solutions/articles/12000047368-aama-layer-convention)、[LibreCAD Manual — Snapping](https://docs.librecad.org/)
