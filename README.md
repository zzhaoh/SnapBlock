# SnapBlock

轻量 **泳装 & 瑜伽服** 参数化打版工具 — 选版型块（Block），调人体尺寸与款式参数，画布即时预览裁片。

当前版本为 **0.1（技术 MVP）**：本地打版仍可独立运行，另提供可选的账户、云项目、套餐与图片 AI 试样服务。云服务需要独立部署及外部供应商配置。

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
- **业务后端**：Python 3.12、Django 5.2、DRF、Django Admin + TOTP
- **AI / 异步**：LangGraph、Celery、Redis、Pydantic；千问视觉 API
- **数据**：PostgreSQL、OSS 私有存储；本地工作区继续使用平台存储
- **测试**：Vitest、Node test runner、pytest；[技术架构文档](./docs/ARCHITECTURE.md)

## 项目结构

前端保留在 `D:\SnapBlock`；后端已迁至独立本地仓库 `D:\SnapBlock-Backend`，迁移项保留原相对路径。

```
D:\SnapBlock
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

D:\SnapBlock-Backend
├── apps/
│   ├── backend/
│   │   ├── api/       HTTP 入口、路由、序列化、接口与运营后台
│   │   ├── worker/    Celery Worker 入口、任务执行与 AI 工作流
│   │   ├── beat/      Celery Beat 入口与定时调度表
│   │   ├── service/   共享模型、迁移、账务、任务提交及供应商接入
│   │   ├── config/    Django 配置与共用 Celery 初始化工厂
│   │   └── tests/     接口、业务、工作流及服务入口测试
│   └── pattern-engine/  固定 Node 打版程序与 JSON 协议
├── deploy/         Dockerfile、Nginx 与 TLS 配置
├── compose.yaml    本地隔离部署
├── compose.production.yaml  生产叠加配置
├── .env.example    环境变量示例
└── .env.smoke      冒烟测试环境配置
```

## 快速开始

**前端环境**：Node.js ≥ 20，[pnpm](https://pnpm.io/) ≥ 9；以下命令在 `D:\SnapBlock` 执行。

```bash
pnpm install
pnpm dev
```

浏览器打开 http://localhost:5173

## 云服务启动

本地编辑不需要以下服务。云工作台地址 `/cloud`，后台地址 `/admin/`。Windows 推荐使用 Docker Desktop / WSL2，生产使用 Linux。

全部部署配置位于后端仓库。本节后端根命令（包括 Compose、pnpm 和 uv）均在 `D:\SnapBlock-Backend` 执行；服务入口表另行注明 Python 子目录。

1. 在后端根目录复制 `.env.example` 为 `.env`，填写随机 `DJANGO_SECRET_KEY` 和 `POSTGRES_PASSWORD`。可运行 `python -c "import secrets; print(secrets.token_urlsafe(48))"` 生成密钥；数据库密码使用随机十六进制以避免 URL 转义问题。
2. 按需配置短信、模型、支付和 OSS。未配置的功能会明确失败，不提供固定验证码或模拟收款接口；本地存储只允许开发模式。
3. 前端源码默认位于平级 `../SnapBlock`；如需覆盖，在后端根 `.env` 配置 `SNAPBLOCK_FRONTEND_DIR`（相对路径从后端仓库根计算）。引擎构建默认直接读取 `../SnapBlock/packages/core/src` 与 `../SnapBlock/packages/blocks/src`；Docker Compose 同样读取该变量，提供额外的 `frontend` 构建上下文。引擎构建后运行不依赖前端源码。
4. 从 `D:\SnapBlock-Backend` 执行（Docker Compose ≥ 2.24.4）：

```bash
docker compose build
docker compose up -d db redis
docker compose run --rm init
docker compose up -d api worker beat web
```

访问 http://localhost:8080 。数据库和 Redis 不映射宿主机端口，Web 默认只监听本机。初始化创建角色、提示词及**未上架**示例套餐，不创建账号或赠送额度。

管理员首次配置需在可信终端手动执行：

```bash
docker compose exec api python manage.py createsuperuser
docker compose exec api python manage.py enroll_admin_mfa 管理员用户名
```

将输出的 TOTP 地址导入认证器，勿截图或存入日志。普通用户通过真实短信注册；管理员不能通过短信登录。运营、客服、财务角色分离，用户管理和退款/补偿操作有权限限制，账务流水不可直接修改。

本机 Python 开发需安装 [uv](https://docs.astral.sh/uv/)、Node.js ≥ 22.9、pnpm 10.33.0 和 PostgreSQL。后端根目录为独立 pnpm workspace，仅包含 `apps/pattern-engine`。设置后端根 `.env` 中的本机数据库地址后，在 `D:\SnapBlock-Backend` 执行：

```bash
pnpm install --frozen-lockfile  # 首次安装引擎依赖
pnpm build                    # 构建引擎
uv sync --project apps/backend --frozen
uv run --project apps/backend --env-file .env python apps/backend/manage.py migrate
uv run --project apps/backend --env-file .env python apps/backend/manage.py initialize_service
uv run --project apps/backend --env-file .env python apps/backend/manage.py runserver 127.0.0.1:8000
```

另开终端在前端仓库 `D:\SnapBlock` 执行 `pnpm dev`；Vite 将 `/api`、`/admin`、`/static` 代理至 8000，端口不变。Celery Worker 和 Beat 请在 Linux/WSL2 或 Compose 中运行，不使用 Windows prefork。桌面端本期不保存云账号凭据。

### 后端服务目录与启动入口

迁仓未改变 Python 子目录。三个服务共用一个后端镜像、依赖环境和数据库，但源码入口按职责分开。从 `D:\SnapBlock-Backend\apps\backend` 目录并在已安装依赖、配置环境变量的 Linux/WSL2 环境中运行：

| 服务 | 入口命令 | 主要源码 |
|------|----------|----------|
| API | `gunicorn api.wsgi:application --bind 0.0.0.0:8000` | `api/urls.py`、`api/views.py`、`api/serializers.py`、`api/admin.py` |
| Worker | `celery -A worker.celery:app worker --loglevel=INFO --concurrency=2` | `worker/tasks.py`、`worker/ai.py` |
| Beat | `celery -A beat.celery:app beat --loglevel=INFO` | `beat/schedule.py` |

`service/jobs.py` 负责提交、确认及预占额度，API 不导入 Worker 工作流；Beat 只按时间表发送消息，任务由 Worker 执行。共用的模型与 `service/migrations` 保持原位置，数据库表名、权限和迁移历史不变。队列任务仍显式使用既有 `service.tasks.*` 名称以兼容旧消息，实际实现已在 `worker/tasks.py`。

Compose 服务名和 `docker compose up -d api worker beat` 用法不变，容器内部启动入口已更新；目录调整后需重建后端镜像并重建 API、Worker、Beat 容器。仅构建后端可执行 `docker compose build api`；自定义进程管理配置需同步替换旧的 `config.wsgi:application` 与 `celery -A config` 入口。

### 生产配置与运维边界

- `.env` 填写真实 HTTPS `PUBLIC_ORIGIN`、对应 `DJANGO_ALLOWED_HOSTS`、OSS 和服务密钥；`TLS_CERT_DIR` 指向包含 `fullchain.pem`、`privkey.pem` 的目录。执行上述 Compose 命令时均增加 `-f compose.yaml -f compose.production.yaml`。叠加配置强制关闭 DEBUG、开启安全 Cookie 和 OSS，并启用 Nginx TLS。
- 默认未开启 HSTS preload，`check --deploy` 可能提示 W021；只有确认域名和子域长期强制 HTTPS 后才考虑加入浏览器预加载名单。
- 内网 API 不得直接暴露公网；可信代理必须覆盖客户端 IP 和协议头。API 前若再增加负载均衡，需按实际可信网段配置 Nginx real IP，不能直接相信来访者的 `X-Forwarded-For`。
- 首期支持手动月卡/年卡续费，套餐期限与价格由运营配置；不提供自动代扣。退款仅自动处理额度完全未用且无预占的订单，其他情况需要人工核算。
- 支付后台配置 `/api/payments/wechat/notify/`、`/api/payments/alipay/notify/` 回调；上线前完成真实下单、重复回调、查单、全额退款与供应商账单核对。平台公钥轮换需要同步配置，不可绕过验签。
- Beat 只能运行一个实例；每 5 秒发送 Outbox、每分钟补偿超时任务、每 5 分钟查单/退款重试、每小时清理私有数据。关注 `job_failed`、`job_backlog`、`payment_reconcile_failed`、`job_data_purge_failed` 日志；外部告警通知渠道需自行配置。
- PostgreSQL 建议改接境内托管实例，启用加密备份及 PITR；当前 Compose 使用独立持久卷，不等同于备份。每天备份业务表及 LangGraph 检查点，在隔离实例恢复并核对订单、额度和任务后才确认备份可用。OSS 配置私有访问、加密及备份保留策略；对象版本历史也需遵循隐私删除政策。
- 图片删除立即禁止读取并取消活动任务，物理文件及相关检查点异步清理；终态任务详细数据保留最多约 7 天。云项目及最近 20 个版本保留至用户删除项目；订单、额度及审计记录按财务合规策略保留。
- 关闭或移除容器前先停止接单并等待 Worker 退出；不要删除数据库/文件卷。发布引擎新版本前处理待确认任务，旧版本任务恢复时会拒绝静默使用新引擎。

### AI 验收边界

仅覆盖已有三角系脖比基尼上衣与侧系带泳裤。模型输出受限参数，不执行生成代码；用户必须确认人体尺寸、面料和不可见结构。几何及配对边检查不能替代合体性、抽褶、松量与全工艺验证。

测试使用替代模型响应和临时支付签名，不证明供应商联调或制版质量。上线前仍需至少 30 套有使用授权、含尺寸及人工参考版的样本，记录款式准确率、参数/几何通过率、人工修正量、耗时与实际费用，并由制版师完成试样审核。还需完成备案、隐私告知、图片使用授权及适用的生成式 AI 服务合规确认；图片默认不用于训练。

### 后端与协议测试

在 `D:\SnapBlock-Backend` 执行（首次先运行 `pnpm install --frozen-lockfile`）：

```bash
pnpm build       # 构建引擎
pnpm test        # 测试引擎
pnpm type-check  # 检查引擎 JavaScript
uv run --project apps/backend pytest -c apps/backend/pyproject.toml apps/backend/tests -q
uv run --project apps/backend ruff check apps/backend
uv run --project apps/backend python apps/backend/manage.py check --settings=config.test_settings
```

默认使用 SQLite 与内存检查点执行单元测试，PostgreSQL/Redis 集成测试会显式跳过。设置 `SNAPBLOCK_TEST_DATABASE_URL`（数据库名必须以 `snapblock_test` 开头）及 `SNAPBLOCK_TEST_REDIS_URL` 指向**独立测试服务**后，重跑 pytest 可验证数据库行锁、支付并发、持久检查点恢复及实际队列投递。禁止指向业务数据库；pytest 会创建并清理测试数据库。Python / 引擎测试的 CI 配置为 `D:\SnapBlock-Backend\.github\workflows\verify.yml`。

客户端测试在 `D:\SnapBlock` 执行 `pnpm --filter @snapblock/web test`；`D:\SnapBlock\.github\workflows\verify.yml` 仅测试和构建客户端。

## 开发命令

以下命令在前端仓库 `D:\SnapBlock` 执行，不包含后端或协议引擎：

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
Pinia (project / pattern store) — 平台本地工作区持久化
    ↓
BlockDefinition.generate() — @snapblock/blocks
    ↓
bodyToCutWidth / 几何 — @snapblock/core
    ↓
PatternPiece[] → Konva 画布渲染
```

- **本地路径**：打版在浏览器计算，平台层保存本地项目，离线编辑不依赖云服务。
- **云端路径**：Vue → Django / PostgreSQL → Outbox / Redis / Celery → LangGraph → 固定 Node 程序 → 现有 core + blocks。
- **保存冲突**：云项目更新需携带打开时的版本号；跨设备冲突会拒绝覆盖。页面刷新失去版本基线时需重新打开云项目或另存副本。

详细设计、数据流、扩展路线见 **[docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)**。

## 新增版型块（开发者）

1. 在 `packages/blocks/src/swim/` 或 `yoga/` 下实现 `BlockDefinition`。
2. 在 `packages/blocks/src/index.ts` 的 `ALL_BLOCKS` 中注册。
3. 运行 `pnpm dev`，侧边栏会自动按 `category` 分组展示。

## DXF 导出

编辑页右上角的「导出 DXF」导出当前服装的可见裁片和草稿，不是整个项目；「导出项目」仍保存可继续编辑的 JSON。转换在客户端完成，无需上传版图。

文件使用 AutoCAD 2007 DXF（AC1021），毫米 1:1，保留当前编辑状态及裁片布局。始终包含净样（L14）；启用缝份预览时附带毛样（L1），启用布纹时附带布纹线（L7），裁片名称位于 L15。净样/毛样显示模式仅影响画布，不裁减导出内容。

圆弧保留为圆弧段，Bezier 和样条以 0.1 mm 弦差容限折线化；毛样沿用现有缝份算法的近似轮廓。数字图层沿用内部 AAMA 映射，但本功能是通用 DXF 导出，不代表完整 AAMA/ASTM 交换认证；生产使用前应在目标 CAD 中核对尺寸和轮廓。浏览器下载文件，桌面端使用保存对话框。

## 路线图（规划）

开发计划按四模块拆分，**当前优先绘图模块**，详见 [docs/plans/DRAWING.md](./docs/plans/DRAWING.md) 与 [docs/PATTERN_CAD_FEATURES.md](./docs/PATTERN_CAD_FEATURES.md)。

- [ ] **绘图**：CadEngine 统一、镜像/对称、工业缝份、刀口对条、工业 DXF 交换、PDF 导出
- [ ] **排版放料**：排料、放码（占位，见 `docs/plans/LAYOUT_NESTING.md`）
- [ ] **AI**：图片到参数、人工确认与试样生成链路已实现，真实样本评测和专业试样验收待完成。
- [ ] **基础设施**：用户、云项目、套餐、支付与后台代码已实现，真实供应商联调和生产运维验收待完成。

## 许可证

共享算法（`packages/core`、`packages/blocks`）的许可证与公开范围尚未决定，前端也不能视为已有开源许可证。`package.json` 中 `"private": true` 仅禁止 npm 发布，不代表 GitHub 仓库权限。对外发布前需明确许可证与公开边界；本次迁移仅为本地分仓，未创建或配置远程仓库。
