import type { PathVertex, PatternPiece, Point2D } from '../types.js'
import { cloneVertex } from '../geometry/path.js'
import { createId } from '../project.js'
import { polylineVertexToPathVertex } from './adapters/pattern.js'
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

export const DEFAULT_CIRCLE_SEGMENTS = 48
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
  const vertices: PathVertex[] = []
  for (let i = 0; i < segments; i++) {
    const angle = (2 * Math.PI * i) / segments
    vertices.push({
      x: center.x + radius * Math.cos(angle),
      y: center.y + radius * Math.sin(angle),
      outgoing: 'line',
    })
  }
  return vertices
}

export function pointsNear(a: Point2D, b: Point2D, tolerance: number): boolean {
  return Math.hypot(a.x - b.x, a.y - b.y) <= tolerance
}

/** 反转开放路径（直线段；曲线段会简化为直线连接） */
export function reverseOpenPath(vertices: PathVertex[]): PathVertex[] {
  if (vertices.length <= 1) return vertices.map(cloneVertex)
  const reversed = [...vertices].reverse()
  return reversed.map((v, i) => ({
    x: v.x,
    y: v.y,
    ...(i < reversed.length - 1 ? { outgoing: 'line' as const } : {}),
  }))
}

export function getOpenDraftSegmentVertices(entity: CadEntity): PathVertex[] | null {
  const path = draftEntityToPath(entity)
  if (!path || path.closed || path.vertices.length < 2) return null
  return path.vertices.map(cloneVertex)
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
  const segments = entities
    .filter(isJoinableDraftSegment)
    .map((entity) => getOpenDraftSegmentVertices(entity))
    .filter((v): v is PathVertex[] => v !== null)

  if (segments.length === 0) {
    return { error: '没有可连接的开放线段' }
  }

  if (segments.length === 1) {
    const chain = segments[0]!
    if (!pointsNear(chain[0]!, chain[chain.length - 1]!, tolerance)) {
      return { error: '轮廓未闭合，请将首尾端点吸附到一起' }
    }
    const closed = chain.slice(0, -1)
    if (closed.length < 3) return { error: '闭合轮廓至少需要 3 个顶点' }
    return { vertices: closed }
  }

  const chained = chainOpenSegments(segments, tolerance)
  if (!chained) {
    return { error: '线段端点未对齐，请拖拽端点吸附连接后再试' }
  }

  if (!pointsNear(chained[0]!, chained[chained.length - 1]!, tolerance)) {
    return { error: '轮廓未闭合，请将首尾端点吸附到一起' }
  }

  const closed = chained.slice(0, -1)
  if (closed.length < 3) return { error: '闭合轮廓至少需要 3 个顶点' }
  return { vertices: closed }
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
        chain = [...chain, ...seg.slice(1).map(cloneVertex)]
        used.add(i)
        extended = true
        break
      }
      if (pointsNear(tail, s1, tolerance)) {
        const rev = reverseOpenPath(seg)
        chain = [...chain, ...rev.slice(1).map(cloneVertex)]
        used.add(i)
        extended = true
        break
      }
      if (pointsNear(head, s1, tolerance)) {
        chain = [...seg.slice(0, -1).map(cloneVertex), ...chain]
        used.add(i)
        extended = true
        break
      }
      if (pointsNear(head, s0, tolerance)) {
        const rev = reverseOpenPath(seg)
        chain = [...rev.slice(0, -1).map(cloneVertex), ...chain]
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
    if (!entity.closed || entity.vertices.length < 3) {
      return { ok: false, reason: entity.closed ? 'unsupported' : 'open-polyline' }
    }
    const vertices = entity.vertices.map((v, i) => {
      const next = entity.vertices[(i + 1) % entity.vertices.length]!
      return polylineVertexToPathVertex(v, next)
    })
    return {
      ok: true,
      piece: {
        id: pieceId,
        name: options?.name ?? defaultPieceName(entity),
        vertices,
        grainAngle: 0,
      },
    }
  }

  if (entity.type === 'circle') {
    const segments = options?.circleSegments ?? DEFAULT_CIRCLE_SEGMENTS
    return {
      ok: true,
      piece: {
        id: pieceId,
        name: options?.name ?? defaultPieceName(entity),
        vertices: circleToPathVertices(entity.center, entity.radius, segments),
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
    const result = draftEntityToPatternPiece(joinable[0]!, {
      name: `${prefix} 1`,
      circleSegments: options?.circleSegments,
    })
    if (result.ok) {
      pieces.push(result.piece)
      convertedEntityIds.push(joinable[0]!.id)
    } else {
      skipped.push({ entityId: joinable[0]!.id, reason: result.reason })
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
