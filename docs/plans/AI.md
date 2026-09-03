# AI 模块开发计划

**状态：P0 规划中（依赖基础设施 I1–I2，与 I3 并行起步）**

AI 辅助打版与设计呈现：自然语言 → 参数化出板，生成结果 **必须过绘图模块校验** 再写入项目。依赖 [基础设施](./INFRASTRUCTURE.md) 的 API、任务队列与文件存储。

---

## 1. 设计原则

1. **AI 不直接写几何内核** — 输出限于 `blockId`、`params`、`measurements` 等结构化字段；裁片由现有 `blocks.generate()` 产生。
2. **校验门禁** — 任何 AI 结果调用 `validatePatternPiece`；失败则返回错误给模型重试或提示用户。
3. **人在回路** — 默认进入「待确认」状态，用户 Accept 后才写入 `editablePieces`。
4. **密钥不出浏览器** — LLM / 生图 API Key 只放在 `apps/api`，Web 只调自家后端。

---

## 2. 阶段计划

### A0 — 契约与 Stub（与 I1 并行，约 3–5 天）

| 交付 | ID | 说明 |
|------|-----|------|
| `AiDraftRequest` / `AiDraftResult` | — | 放在 `packages/core` 或 `packages/api-client` |
| `POST /ai/draft` stub | K1 | 返回固定 bikini 参数，打通 E2E |
| Block 目录 API | — | `GET /blocks` 供 prompt 注入 schema |

```typescript
// 契约示意（非最终实现）
interface AiDraftRequest {
  prompt: string
  projectId?: string
  garmentHint?: 'swim' | 'yoga'
  measurements?: Partial<BodyMeasurements>
}

interface AiDraftResult {
  blockId: string
  params: BlockParams
  measurements?: BodyMeasurements
  fabricId?: string
  explanation?: string
  validation?: { ok: boolean; issues: string[] }
}
```

---

### A1 — 文案 → 参数化出板（约 1–2 周）

| 交付 | ID | 说明 |
|------|-----|------|
| LLM 集成 | K1 | OpenAI / Anthropic / 国内模型可配置 |
| Prompt 模板 | K1 | 注入 `ALL_BLOCKS` 的 paramSchema、尺寸字段说明 |
| JSON 模式输出 | K1 | structured output / tool call，解析 blockId+params |
| 流式响应（可选） | — | SSE `POST /ai/draft/stream` |

**验收**：输入「比基尼下装，浪高 8cm，腰围 68」→ 返回合法 `blockId` + params；Web 一键应用到当前服装。

---

### A2 — 校验闭环（约 1 周）

| 交付 | ID | 说明 |
|------|-----|------|
| 生成后自动 `generate()` + `validate` | K4 | 服务端跑 blocks + validation |
| 失败重试策略 | K4 | 最多 N 次，把 issues 反馈给 LLM |
| Web UI：AI 建议卡片 | — | 预览裁片 + 校验状态 + 接受/拒绝 |

**验收**：故意让 AI 输出越界参数时，被校验拦截或自动修正；不接受非法裁片入库。

---

### A3 — 设计图 / 模特预览（约 2–3  week）

| 交付 | ID | 说明 |
|------|-----|------|
| 异步任务 | — | BullMQ：`ai_image_jobs` 表 + worker |
| 款式平面图 | K6 | 文本+参数 → 2D 款式示意（DALL·E / SD API） |
| 模特上身预览 | K5 | 2D 合成 MVP（模特模板 + 款式描述） |
| 资源存储 | — | S3/本地 `uploads/`，项目内引用 URL |

**验收**：提交任务 → 轮询/WebSocket 完成 → 项目内可查看生成图。

---

### A4 — 中长期 backlog

| 功能 | ID | 说明 |
|------|-----|------|
| 参考图 → 轮廓提示 | K2 | 视觉模型 + 人工确认，不自动替换 vertices |
| AI 改局部曲线 | K3 | 高风险，需 diff + undo + 校验 |
| 2D → 3D / 虚拟试衣 | K7 | 重资产，独立评估 |

---

## 3. 功能索引

| ID | 功能 | 优先级 | 阶段 | 现状 |
|----|-----|--------|------|------|
| K1 | 文案 → 参数化出板 | P0 | A1 | ❌ |
| K4 | 自动校验再出板 | P0 | A2 | ❌ |
| K5 | 模特上身预览图 | P0 | A3 | ❌ |
| K6 | 款式设计图生成 | P0 | A3 | ❌ |
| K2 | 参考图 → 结构 | P1 | A4 | ❌ |
| K3 | AI 改局部曲线 | P2 | A4 | ❌ |
| K7 | 2D → 3D | P2 | A4 | ❌ |

---

## 4. 依赖关系

```text
基础设施 I1（API 骨架）
    → I2（鉴权）
    → A0（契约 + stub）
    → A1（LLM 出板）+ I3（项目 API，存结果）
    → A2（校验闭环）
    → A3（异步生图，需 Redis + 存储）
```

绘图模块 **暂停于 W3–W4**，但现有 **Block 库 + validatePatternPiece + 画布** 为 AI 必要前置，无需等 DXF/对条。

---

## 5. 相关文档

- [开发计划总览](../PATTERN_CAD_FEATURES.md)
- [基础设施](./INFRASTRUCTURE.md)
- [绘图模块](./DRAWING.md) — 暂停点与校验能力
