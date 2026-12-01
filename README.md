# SnapBlock

轻量的泳装与瑜伽服参数化打版客户端：选择版型块、录入人体尺寸和面料参数，在画布中编辑裁片并导出文件。

本仓库包含 Web 应用、Tauri 桌面壳和全部客户端算法包。本地项目、参数化打版、曲线编辑、校验与 DXF 导出均在客户端完成，启动这些功能不需要账户、环境变量或额外服务。

当前版本为 **0.1**。内置版型用于设计与试样，几何校验通过不等于经过专业制版或实物合体性验证。

## 快速开始

在仓库根目录执行。使用 **Node.js 22+** 和 **pnpm 10.33.0**；CI 与独立前端镜像使用 Node.js 22。

```bash
# 尚未安装 pnpm 时执行
npm install --global pnpm@10.33.0

pnpm install --frozen-lockfile
pnpm dev
```

打开终端显示的地址，默认是 http://localhost:5173 。开发时直接引用工作区源码，不需要预先生成包的 `dist`。

1. 在首页新建项目，选择泳装或瑜伽服版型。
2. 设置人体尺寸、面料和款式参数。
3. 在画布编辑裁片、控制柄、草稿和逐边缝份。
4. 使用「尺寸 / 校验」检查轮廓，再导出项目或 DXF。

首页和本地编辑页可独立使用。「云工作台」是可选联网扩展入口，不属于本地使用流程，也不作为启动检查步骤。

云工作台的 AI 流程使用参考图、人体尺寸、面料和可选的款式/工艺说明，直接生成二维裁片与配缝关系，无需匹配内置版型。用户核对预览和推断事项后确认生成，再进入本地编辑器修改。新流程不按款式名称设白名单，但缺少关键尺寸、不可表达的结构或无法通过校验的结果仍会被拒绝；不代表任意款式都已通过专业打版和实物试样验证。短信、模型、存储和支付依赖独立后端配置。

AI 生成的服装以「自由裁片」保存，保留裁剪数量、用料及生成时的工艺说明，不会按“上衣/下衣”等名称转换为模板。自由裁片修改人体尺寸或面料后不会自动重绘；手动改变轮廓后，原配缝索引和工艺说明需要重新核对。内置参数化版型仍用于本地快捷创建。

首次安装依赖需要下载软件包。Web 当前不是带离线资源缓存的 PWA；本地计算不需要联网，不代表未加载的网页资源也能离线打开。

## 本地功能

| 能力 | 当前范围 |
|------|----------|
| 项目管理 | 本地项目、项目内多件服装、共享人体尺寸、JSON 导入导出 |
| 参数化生成 | 版型块、款式参数、面料预设与松量策略 |
| 曲线编辑 | 直线、圆弧、二次/三次 Bezier、样条、控制柄及保形插点/切割 |
| 草稿与变换 | 辅助线、矩形、圆、草稿转裁片、平移、镜像、旋转、缩放 |
| 画布交互 | 选择、捕捉、网格/标尺、结构点、数值输入、撤销重做 |
| 缝份 | 全局/裁片/单边宽度、净样/毛样切换、自适应采样与轮廓清理 |
| 校验与测量 | 退化边、自交、无效毛样提示，以及周长、面积、逐边长度 |
| 文件导出 | 可继续编辑的 `.snapblock.json` 和毫米 1:1 DXF |

### 内置版型块

| 分类 | ID | 名称 |
|------|----|------|
| 泳装 | `swim-bikini-top` | 比基尼上衣 |
| 泳装 | `swim-bikini-bottom` | 比基尼下装 |
| 泳装 | `swim-skirt` | 泳装裙 |
| 泳装 | `swim-cover-up` | 泳装外套 |
| 瑜伽 | `yoga-high-waist-leggings` | 高腰瑜伽裤 |

## 项目结构与技术栈

```text
apps/
  web/          Vue 3、Pinia、Vite、Konva，共用编辑界面
  desktop/      Tauri 2 桌面壳及原生文件适配
packages/
  core/         TypeScript 领域模型、CAD 引擎、几何、缝份和校验
  blocks/       版型块实现与注册表
  platform/     浏览器与桌面的存储、文件和导出接口
docs/
  ARCHITECTURE.md  客户端架构与开发约定
```

工作区由 pnpm 管理，客户端测试使用 Vitest；DXF 编码使用 `@tarikjabiri/dxf`，缝份布尔运算使用 `polygon-clipping`。

## 构建、预览与测试

### Web 生产构建

从全新检出开始，使用包含工作区依赖的构建命令：

```bash
pnpm --filter @snapblock/web... -r build
pnpm --filter @snapblock/web preview
```

构建结果位于 `apps/web/dist`。预览地址以终端输出为准，默认是 http://localhost:4173 。不要直接双击构建目录中的 HTML 文件。

静态托管时发布 `apps/web/dist` 的内容。当前路由使用 History 模式，应将找不到静态文件的页面请求回退到 `index.html`，以支持直接访问或刷新 `/project/:id`。默认构建面向站点根路径；子路径发布需要同步调整 Vite 的 `base` 与路由基路径。

### 完整客户端检查

```bash
pnpm test
pnpm --filter @snapblock/web test
pnpm --filter @snapblock/web... -r build
pnpm type-check
```

`pnpm test` 覆盖 `core` 和 `platform`，Web 测试需单独执行。全工作区类型检查放在构建之后，确保工作区包的类型声明已生成；测试及 Vite 开发不依赖预先存在的构建产物。

### 命令速查

| 命令 | 用途 |
|------|------|
| `pnpm dev` | Web 开发服务器 |
| `pnpm --filter @snapblock/web... -r build` | 按依赖顺序构建 Web 及其工作区依赖，推荐用于纯 Web 构建 |
| `pnpm build:web` | 仅构建 Web；先确保工作区依赖已构建 |
| `pnpm --filter @snapblock/web preview` | 本机预览 Web 生产构建 |
| `pnpm test` | 核心算法和平台测试 |
| `pnpm --filter @snapblock/web test` | 编辑状态、DXF 和客户端交互逻辑测试 |
| `pnpm type-check` | 全工作区 TypeScript 检查 |
| `pnpm dev:desktop` | 桌面开发，自动启动共用 Web 界面 |
| `pnpm build:desktop` | 构建桌面安装包 |
| `pnpm build` | 构建所有工作区，包括桌面安装包，需要原生开发环境 |

### 桌面开发

桌面版与浏览器共用同一套编辑界面。除 Node.js 和 pnpm 外，还需 Rust/Cargo 与目标系统的 Tauri 2 开发依赖；Windows 需要 MSVC C++ 构建工具和 WebView2，macOS 需要 Xcode Command Line Tools，Linux 需要对应 WebKitGTK 等系统依赖。

```bash
pnpm dev:desktop
```

桌面开发配置使用 5173 端口，应确保该端口可用。生成安装包前先构建客户端依赖：

```bash
pnpm --filter @snapblock/web... -r build
pnpm build:desktop
```

Web 使用浏览器本地工作区；桌面版提供应用本地工作区和原生打开/保存对话框。不同浏览器、站点地址和桌面实例不共享本地存储，建议定期导出项目文件备份。

## 项目文件与 DXF

「导出项目」保存可继续编辑的项目 JSON；「导出 DXF」只导出**当前服装中可见的裁片与草稿**，不是整个项目。

- DXF 使用 AutoCAD 2007（AC1021），长度单位为毫米，几何保持 1:1 和当前布局。
- 净样位于 L14；开启缝份显示时附带毛样 L1。净样/毛样/双线视图只控制画布显示，不单独裁减导出内容。
- 导出设置中**文字默认开启、布纹默认关闭**，每次打开恢复默认选择，不改变画布显示。名称位于 L15，布纹位于 L7。
- 名称高度按当前画布缩放换算，保持相对裁片的显示比例；缩放不改变 DXF 裁片的实际尺寸。
- 净样圆弧保留为圆弧段；Bezier 和样条按 0.1 mm 弦差容限折线化。毛样复用画布的稳健缝份轮廓，默认采样容差为 0.05 mm。
- 净样自交、毛样孔洞/多轮廓或无法可靠计算时，会阻止含毛样导出并显示原因；不会用净样冒充毛样。修复后可重试，仅净样导出不等于通过生产校验。
- 浏览器下载文件，桌面使用保存对话框。数字图层映射不代表完整 AAMA/ASTM 交换认证，生产使用前应在目标 CAD 中核对轮廓与尺寸。

## 开发与后续能力

新增版型块时，在 `packages/blocks/src/swim/` 或 `yoga/` 实现 `BlockDefinition`，在 `ALL_BLOCKS` 注册，并验证默认参数与边界参数生成的裁片。数据流、松量计算、曲线和平台职责见 [客户端架构](./docs/ARCHITECTURE.md)。

尚待完善的客户端能力包括配缝与刀口、公式约束、DXF 导入、PDF/分幅打印。**放码与排料是独立模块**：前者生成不同尺码的裁片，后者把确定尺码的裁片排到布幅上；当前都不应视为已交付功能。

## 前后端与公共协议

SnapBlock 是独立前端仓库，负责 CAD 算法、AI 裁片 JSON 的几何检查、预览与编辑。SnapBlock-Backend 使用 Go + Gin + Eino，只通过 HTTP 调用/保存/查询数据，不需要 Node 或本仓库源码。

公共仓库 SnapBlock-Shared 只维护语言无关的协议、参考数据和版本，不包含 npm/Go 接入包。前后端各自使用 protocol.lock.json 锁定版本与 SHA-256，由各自脚本自动获取 JSON。前端命令为 `pnpm protocol:sync --source D:\SnapBlock-Shared`（配置远程后无需 --source），构建前运行 `pnpm protocol:check`。自动生成的缓存随仓库提交，三个仓库独立构建，不依赖相邻源码路径。升级步骤见 [协议管理](docs/PROTOCOL.md)。

AI 输出裁片 JSON 后，由浏览器检查；用户可确认保存，或通过 HTTP 提交反馈请 AI 修正。独立镜像、代理地址和部署步骤见 [部署说明](docs/DEPLOYMENT.md)。

## 许可证

本仓库以 [MIT 许可证](./LICENSE) 授权。版权人 zhaohan，年份 2026；许可全文见仓库根目录的 `LICENSE`。

`package.json` 中的 `"private": true` 仅阻止将这些包发布到 npm。它不改变 MIT 许可，也不代表仓库可见性。
