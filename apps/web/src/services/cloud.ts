import type { Project, PatternPiece, ConstructionNotes } from '@snapblock/core'

/** 当前登录用户及可用的云端额度。 */
export interface CloudUser {
  id: number
  phone: string
  entitlements: { credits: number; reserved: number; project_limit: number; expires_at: string | null }
}
/** 会话身份与用于写请求的 CSRF 令牌。 */
export interface CloudSession { csrfToken: string; user: CloudUser | null }
/** 云端列表的分页响应。 */
export interface Page<T> { results: T[]; next: string | null; count: number }
/** 云项目版本信息，兼容原 CAD 文档与 AI 打版协议。 */
export interface CloudProject { id: string; name: string; revision: number; document?: Project | Spec }
/** 可购买套餐的价格、期限和项目额度。 */
export interface Plan { id: number; name: string; price_fen: number; duration_days: number; credits: number; project_limit: number }
/** 支付订单状态与扫码支付信息。 */
export interface Order { id: string; status: string; price_fen: number; channel: string; checkout: { qr_code?: string }; snapshot: { name: string } }
/** 跨 HTTP 传输的原始打版 JSON，几何检查由客户端执行。 */
export interface Spec {
  protocolVersion: number; unit: string; id: string; name: string
  measurements: Project['measurements']; fabricId: string
  brief?: string
  garments: ({ blockId: string; label: string; params: Record<string, number> } | {
    label: string
    pieces: (PatternPiece & { cutCount: number; material: string; notes: string[] })[]
    seams: ConstructionNotes['seams']; notes: string[]
  })[]
  assumptions: string[]
  createdAt?: string; updatedAt?: string
}
/** AI 任务状态、待确认方案及兼容旧版的结果字段。 */
export interface Job {
  id: string; status: string; error: string; asset_id: string; project: string | null
  draft?: { summary: string; assumptions: string[]; previewSvg?: string; warnings?: string[] }; specification?: Spec | null
  result?: { specification?: Spec; project?: Project; previewSvg?: string; metadata?: { warnings?: string[]; geometryValidation?: string } }
}
/** 云工作台需要展示的面料与人体尺寸字段。 */
export interface Catalog {
  fabrics: { id: string; name: string }[]
  measurements: { key: keyof Project['measurements']; label: string; min: number; max: number; step: number }[]
}

let csrfToken = ''
let accountId: number | null = null
const projectBases = new Map<string, { id: string; revision: number }>()

/** 读取当前账号保存云项目时使用的版本基线。 */
export function projectBase(userId: number, localId: string) {
  return accountId === userId ? projectBases.get(localId) : undefined
}
/** 记录已打开或保存的云版本，用于检测并发修改。 */
export function rememberProjectBase(userId: number, localId: string, project: CloudProject) {
  if (accountId === userId) projectBases.set(localId, { id: project.id, revision: project.revision })
}
/** 删除云项目后清除对应的本地版本基线。 */
export function forgetProjectBase(projectId: string) {
  for (const [localId, base] of projectBases) {
    if (base.id === projectId) projectBases.delete(localId)
  }
}

/** 通过同源 HTTP 发送请求，维护会话隔离并为写请求附加 CSRF。 */
export async function cloudRequest<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  if (method !== 'GET' && !csrfToken) await session()
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (method !== 'GET') headers['X-CSRFToken'] = csrfToken
  const form = body instanceof FormData
  if (body !== undefined && !form) headers['Content-Type'] = 'application/json'
  const response = await fetch(`/api/${path}`, {
    method, headers, credentials: 'same-origin', signal: AbortSignal.timeout(30000),
    body: body === undefined ? undefined : form ? body : JSON.stringify(body),
  })
  if (response.status === 204) return undefined as T
  const payload = await response.json().catch(() => {
    throw new Error('后端未返回有效 JSON，请确认服务和反向代理已正确启动')
  })
  if (!response.ok) {
    const message = typeof payload.detail === 'string' ? payload.detail : JSON.stringify(payload)
    throw new Error(message)
  }
  if (typeof payload.csrfToken === 'string') {
    csrfToken = payload.csrfToken
    const nextAccount = payload.user?.id ?? null
    if (accountId !== nextAccount) projectBases.clear()
    accountId = nextAccount
  }
  return payload as T
}
/** 获取当前登录状态并刷新 CSRF 令牌。 */
export async function session() { return cloudRequest<CloudSession>('auth/session/') }
