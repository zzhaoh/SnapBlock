import type { PathVertex, PatternPiece, Point2D } from '../types.js'
import { cloneVertex, flattenVertices, materializePathSplines, splitPathEdgeAt } from '../geometry/path.js'
import { polygonSignedArea } from '../validation/piece-validation.js'
import { createId } from '../project.js'
import { draftEntityToPath, isEditableDraftPath } from './draft-path.js'
import type { CadEntity } from './types.js'

export type DraftToPieceFailureReason =
  | 'open-polyline'
  | 'line-not-closed'
  | 'unsupported'
  | 'join-failed'

export type DraftToPieceResult =
  | { ok: true; piece: PatternPiece }
  | { ok: false; reason: DraftToPieceFailureReason; message?: string }

export const DEFAULT_CIRCLE_SEGMENTS = 4
export const DEFAULT_JOIN_TOLERANCE = 0.2

function defaultPieceName(entity: CadEntity): string {
  if (entity.type === 'circle') return '圆形'
  if (entity.type === 'polyline') {
    if (entity.vertices.length === 4) return '矩形'
    return '多边形'
  }
  return '图形'
}

export function circleToPathVertices(
  center: Point2D,
  radius: number,
  segments = DEFAULT_CIRCLE_SEGMENTS,
): PathVertex[] {
  if (![center.x, center.y, radius].every(Number.isFinite) || radius <= 0) return []
  // segments 表示精确圆弧段数，而不是折线采样点数；一段不能表示整圆。
  const count = Number.isFinite(segments) && segments >= 2
    ? Math.floor(segments)
    : DEFAULT_CIRCLE_SEGMENTS
  const vertices: PathVertex[] = []
  for (let i = 0; i < count; i++) {
    const angle = (2 * Math.PI * i) / count
    vertices.push({
      x: center.x + radius * Math.cos(angle),
      y: center.y + radius * Math.sin(angle),
      outgoing: 'arc',
      arcBulge: Math.tan(Math.PI / (2 * count)),
    })
  }
  return vertices
}

export function pointsNear(a: Point2D, b: Point2D, tolerance: number): boolean {
  return Math.hypot(a.x - b.x, a.y - b.y) <= tolerance
}

/** 反转开放路径，边参数随边迁移，样条先固化为等价三次贝塞尔。 */
export function reverseOpenPath(vertices: PathVertex[]): PathVertex[] {
  if (vertices.length <= 1) return vertices.map(cloneVertex)
  const source = materializePathSplines(vertices, false)
  const reversed: PathVertex[] = source.map((v) => ({
    x: v.x,
    y: v.y,
    ...(v.structurePointId ? { structurePointId: v.structurePointId } : {}),
  })).reverse()
  for (let i = 0; i < source.length - 1; i++) {
    const from = source[source.length - 2 - i]!
    const to = source[source.length - 1 - i]!
    const start = reversed[i]!
    const end = reversed[i + 1]!
    start.outgoing = from.outgoing ?? 'line'
    if (start.outgoing === 'cubic') {
      if (to.handleIn) start.handleOut = { ...to.handleIn }
      if (from.handleOut) end.handleIn = { ...from.handleOut }
    } else if (start.outgoing === 'quadratic') {
      if (from.handleOut) start.handleOut = { ...from.handleOut }
    } else if (start.outgoing === 'arc') {
      start.arcBulge = -(from.arcBulge ?? 0.25)
    }
  }
  return reversed
}

export function getOpenDraftSegmentVertices(entity: CadEntity): PathVertex[] | null {
  const path = draftEntityToPath(entity)
  if (!path || path.closed || path.vertices.length < 2) return null
  // 必须在连接改变邻点之前冻结开放样条的端点切线。
  return materializePathSplines(path.vertices, false)
}

export function isJoinableDraftSegment(entity: CadEntity): boolean {
  return isEditableDraftPath(entity)
}

/**
 * 将多条开放线段按端点连接成闭合轮廓。
 * 端点需在 tolerance 内对齐（可先用捕捉拖拽连接）。
 */
export function tryJoinDraftEntitiesToClosedPath(
  entities: CadEntity[],
  tolerance = DEFAULT_JOIN_TOLERANCE,
): { vertices: PathVertex[] } | { error: string } {
  const segments: PathVertex[][] = []
  for (const entity of entities.filter(isJoinableDraftSegment)) {
    const segment = getOpenDraftSegmentVertices(entity)
    // 不可静默过滤无效实体，否则批量转换会把未参与闭合的实体也删除。
    if (!segment) return { error: '存在无法连接的开放线段' }
    segments.push(segment)
  }
  if (segments.length === 0) return { error: '没有可连接的开放线段' }

  const chained = chainOpenSegments(segments, tolerance)
  if (!chained) {
    return { error: '线段端点未对齐，请拖拽端点吸附连接后再试' }
  }
  if (!pointsNear(chained[0]!, chained[chained.length - 1]!, tolerance)) {
    return { error: '轮廓未闭合，请将首尾端点吸附到一起' }
  }

  const aligned = alignOpenEndpoint(chained, chained.length - 1, chained[0]!)
  const closed = aligned.slice(0, -1)
  closed[0] = mergeJunction(aligned[aligned.length - 1]!, aligned[0]!)
  return normalizeClosedPath(closed)
}

function normalizeClosedPath(vertices: PathVertex[]): { vertices: PathVertex[] } | { error: string } {
  if (vertices.length < 2) return { error: '闭合轮廓至少需要 3 个顶点' }
  const exact = materializePathSplines(vertices, true)
  const area = Math.abs(polygonSignedArea(flattenVertices(exact, true, 32)))
  if (!Number.isFinite(area) || area < 1e-6) return { error: '闭合轮廓面积不足，无法转为裁片' }
  if (exact.length === 2) {
    const edgeIndex = exact.findIndex((v) => v.outgoing && v.outgoing !== 'line')
    if (edgeIndex < 0) return { error: '闭合轮廓至少需要 3 个顶点' }
    return { vertices: splitPathEdgeAt(exact, edgeIndex, 0.5, true) }
  }
  return { vertices: exact }
}

/** 吸附只移动端点及其控制点，保留相邻端点的控制点。 */
function alignOpenEndpoint(vertices: PathVertex[], index: number, target: Point2D): PathVertex[] {
  const result = vertices.map(cloneVertex)
  const original = vertices[index]!
  const moved = result[index]!
  const dx = target.x - original.x
  const dy = target.y - original.y
  if (dx === 0 && dy === 0) return result
  const translate = (p: Point2D): Point2D => ({ x: p.x + dx, y: p.y + dy })
  if (moved.handleIn) moved.handleIn = translate(moved.handleIn)
  if (moved.handleOut) moved.handleOut = translate(moved.handleOut)
  const neighbor = index === 0 ? vertices[1]! : vertices[index - 1]!
  const midpoint = { x: (original.x + neighbor.x) / 2, y: (original.y + neighbor.y) / 2 }
  if (index === 0 && moved.outgoing === 'quadratic' && !original.handleOut) {
    moved.handleOut = translate(midpoint)
  } else if (index > 0 && neighbor.outgoing === 'quadratic') {
    // 二次曲线的入向控制点存储在前一个顶点上。
    result[index - 1]!.handleOut = translate(neighbor.handleOut ?? midpoint)
  }
  moved.x = target.x
  moved.y = target.y
  return result
}

/** 前段只贡献入柄，后段贡献出边类型、出柄和 bulge。 */
function mergeJunction(incoming: PathVertex, outgoing: PathVertex): PathVertex {
  const joint = cloneVertex(outgoing)
  delete joint.handleIn
  if (incoming.handleIn) joint.handleIn = { ...incoming.handleIn }
  if (!joint.structurePointId && incoming.structurePointId) {
    joint.structurePointId = incoming.structurePointId
  }
  return joint
}

function joinOpenPaths(before: PathVertex[], after: PathVertex[], anchor: Point2D): PathVertex[] {
  const left = alignOpenEndpoint(before, before.length - 1, anchor)
  const right = alignOpenEndpoint(after, 0, anchor)
  return [
    ...left.slice(0, -1),
    mergeJunction(left[left.length - 1]!, right[0]!),
    ...right.slice(1),
  ]
}

function chainOpenSegments(
  segments: PathVertex[][],
  tolerance: number,
): PathVertex[] | null {
  const used = new Set<number>()
  let chain = segments[0]!.map(cloneVertex)
  used.add(0)

  while (used.size < segments.length) {
    let extended = false
    const head = chain[0]!
    const tail = chain[chain.length - 1]!

    for (let i = 0; i < segments.length; i++) {
      if (used.has(i)) continue
      const seg = segments[i]!
      const s0 = seg[0]!
      const s1 = seg[seg.length - 1]!

      if (pointsNear(tail, s0, tolerance)) {
        chain = joinOpenPaths(chain, seg, tail)
        used.add(i)
        extended = true
        break
      }
      if (pointsNear(tail, s1, tolerance)) {
        chain = joinOpenPaths(chain, reverseOpenPath(seg), tail)
        used.add(i)
        extended = true
        break
      }
      if (pointsNear(head, s1, tolerance)) {
        chain = joinOpenPaths(seg, chain, head)
        used.add(i)
        extended = true
        break
      }
      if (pointsNear(head, s0, tolerance)) {
        chain = joinOpenPaths(reverseOpenPath(seg), chain, head)
        used.add(i)
        extended = true
        break
      }
    }

    if (!extended) return null
  }

  return chain
}

export function pathVerticesToPatternPiece(
  vertices: PathVertex[],
  name = '图形',
  pieceId?: string,
): PatternPiece {
  return {
    id: pieceId ?? createId('piece'),
    name,
    vertices: vertices.map(cloneVertex),
    grainAngle: 0,
  }
}

/** 将手动画线/图形转为闭合裁片轮廓 */
export function draftEntityToPatternPiece(
  entity: CadEntity,
  options?: { name?: string; pieceId?: string; circleSegments?: number },
): DraftToPieceResult {
  const pieceId = options?.pieceId ?? createId('piece')

  if (entity.type === 'polyline') {
    if (!entity.closed) return { ok: false, reason: 'open-polyline' }
    const normalized = normalizeClosedPath(draftEntityToPath(entity)!.vertices)
    if ('error' in normalized) {
      return { ok: false, reason: 'unsupported', message: normalized.error }
    }
    return {
      ok: true,
      piece: {
        id: pieceId,
        name: options?.name ?? defaultPieceName(entity),
        vertices: normalized.vertices,
        grainAngle: 0,
      },
    }
  }

  if (entity.type === 'circle') {
    const segments = options?.circleSegments ?? DEFAULT_CIRCLE_SEGMENTS
    const normalized = normalizeClosedPath(circleToPathVertices(entity.center, entity.radius, segments))
    if ('error' in normalized) {
      return { ok: false, reason: 'unsupported', message: normalized.error }
    }
    return {
      ok: true,
      piece: {
        id: pieceId,
        name: options?.name ?? defaultPieceName(entity),
        vertices: normalized.vertices,
        grainAngle: 0,
      },
    }
  }

  if (entity.type === 'line' || entity.type === 'constructionLine') {
    return { ok: false, reason: 'line-not-closed' }
  }

  return { ok: false, reason: 'unsupported' }
}

export interface ConvertDraftEntitiesResult {
  pieces: PatternPiece[]
  convertedEntityIds: string[]
  skipped: { entityId: string; reason: DraftToPieceFailureReason; message?: string }[]
}

/** 批量转换；多条开放线段会先尝试合并为闭合轮廓 */
export function convertDraftEntitiesToPieces(
  entities: CadEntity[],
  options?: { namePrefix?: string; circleSegments?: number; joinTolerance?: number },
): ConvertDraftEntitiesResult {
  const prefix = options?.namePrefix ?? '图形'
  const pieces: PatternPiece[] = []
  const convertedEntityIds: string[] = []
  const skipped: ConvertDraftEntitiesResult['skipped'] = []

  const joinable = entities.filter(isJoinableDraftSegment)
  const nonJoinable = entities.filter((e) => !isJoinableDraftSegment(e))

  if (joinable.length >= 2) {
    const joined = tryJoinDraftEntitiesToClosedPath(
      joinable,
      options?.joinTolerance ?? DEFAULT_JOIN_TOLERANCE,
    )
    if ('vertices' in joined) {
      pieces.push(
        pathVerticesToPatternPiece(joined.vertices, `${prefix} 1`),
      )
      convertedEntityIds.push(...joinable.map((e) => e.id))
    } else if (joinable.length === entities.length) {
      for (const entity of joinable) {
        skipped.push({ entityId: entity.id, reason: 'join-failed', message: joined.error })
      }
      return { pieces, convertedEntityIds, skipped }
    } else {
      for (const entity of joinable) {
        skipped.push({ entityId: entity.id, reason: 'join-failed', message: joined.error })
      }
    }
  } else if (joinable.length === 1) {
    const joined = tryJoinDraftEntitiesToClosedPath(
      joinable,
      options?.joinTolerance ?? DEFAULT_JOIN_TOLERANCE,
    )
    if ('vertices' in joined) {
      pieces.push(pathVerticesToPatternPiece(joined.vertices, `${prefix} 1`))
      convertedEntityIds.push(joinable[0]!.id)
    } else {
      const result = draftEntityToPatternPiece(joinable[0]!)
      if (!result.ok) {
        skipped.push({ entityId: joinable[0]!.id, reason: result.reason, message: joined.error })
      }
    }
  }

  nonJoinable.forEach((entity, index) => {
    const result = draftEntityToPatternPiece(entity, {
      name: `${prefix} ${pieces.length + index + 1}`,
      circleSegments: options?.circleSegments,
    })
    if (result.ok) {
      pieces.push(result.piece)
      convertedEntityIds.push(entity.id)
    } else {
      skipped.push({ entityId: entity.id, reason: result.reason })
    }
  })

  return { pieces, convertedEntityIds, skipped }
}

export function draftToPieceFailureMessage(
  reason: DraftToPieceFailureReason,
  message?: string,
): string {
  if (message) return message
  switch (reason) {
    case 'line-not-closed':
      return '单条直线无法转为裁片，请用多条线段围成闭合区域后一起选中转换'
    case 'open-polyline':
      return '开放多段线无法转为裁片，请将端点吸附连接成闭合轮廓'
    case 'join-failed':
      return '无法连接线段，请确保端点已吸附对齐并围成闭合区域'
    default:
      return '该图形类型暂不支持转为裁片'
  }
}
