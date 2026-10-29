import type { Project } from '@snapblock/core'

export interface CloudUser {
  id: number
  phone: string
  entitlements: { credits: number; reserved: number; project_limit: number; expires_at: string | null }
}
export interface CloudSession { csrfToken: string; user: CloudUser | null }
export interface Page<T> { results: T[]; next: string | null; count: number }
export interface CloudProject { id: string; name: string; revision: number; document?: Project }
export interface Plan { id: number; name: string; price_fen: number; duration_days: number; credits: number; project_limit: number }
export interface Order { id: string; status: string; price_fen: number; channel: string; checkout: { qr_code?: string }; snapshot: { name: string } }
export interface Spec {
  protocolVersion: number; unit: string; id: string; name: string
  measurements: Project['measurements']; fabricId: string
  garments: { blockId: string; label: string; params: Record<string, number> }[]
  assumptions: string[]
}
export interface Job {
  id: string; status: string; error: string; asset_id: string; project: string | null
  draft?: { summary: string; assumptions: string[] }; specification?: Spec | null
  result?: { project?: Project; previewSvg?: string; metadata?: { warnings: string[] } }
}
export interface Catalog {
  fabrics: { id: string; name: string }[]
  measurements: { key: keyof Project['measurements']; label: string; min: number; max: number; step: number }[]
}

let csrfToken = ''
let accountId: number | null = null
const projectBases = new Map<string, { id: string; revision: number }>()

export function projectBase(userId: number, localId: string) {
  return accountId === userId ? projectBases.get(localId) : undefined
}
export function rememberProjectBase(userId: number, localId: string, project: CloudProject) {
  if (accountId === userId) projectBases.set(localId, { id: project.id, revision: project.revision })
}
export function forgetProjectBase(projectId: string) {
  for (const [localId, base] of projectBases) {
    if (base.id === projectId) projectBases.delete(localId)
  }
}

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
export async function session() { return cloudRequest<CloudSession>('auth/session/') }
