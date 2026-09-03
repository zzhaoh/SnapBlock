import type { CurveMode, PathVertex, Point2D } from '../types.js'
import {
  findEdgeInsertPoint,
  getEdgeModeAt,
  insertVertexOnPathEdge,
  movePointPickVertex,
  moveVertex,
  nearestPathEdge,
  sampleEdgePolyline,
  setEdgeMode,
  updateArcBulge,
  updateHandle,
} from '../geometry/path.js'
import type { CadEntity, PolylineEntity, PolylineVertex } from './types.js'

export function isEditableDraftPath(entity: CadEntity): boolean {
  return (
    entity.type === 'line' ||
    entity.type === 'constructionLine' ||
    (entity.type === 'polyline' && !entity.closed)
  )
}

export function isDraftMovable(entity: CadEntity): boolean {
  return (
    entity.type === 'line' ||
    entity.type === 'constructionLine' ||
    entity.type === 'polyline' ||
    entity.type === 'circle'
  )
}

function hasCurveMetadata(vertices: PathVertex[]): boolean {
  return vertices.some(
    (v) =>
      (v.outgoing && v.outgoing !== 'line') ||
      v.handleIn ||
      v.handleOut ||
      v.arcBulge !== undefined,
  )
}

export function polylineVertexToDraftPathVertex(
  v: PolylineVertex,
  next?: PolylineVertex,
): PathVertex {
  const result: PathVertex = { x: v.x, y: v.y }
  if (v.outgoing === 'arc' && v.arcBulge !== undefined) {
    result.outgoing = 'arc'
    result.arcBulge = v.arcBulge
  } else if (v.outgoing === 'cubic' || v.outgoing === 'quadratic') {
    result.outgoing = v.outgoing
  } else if (Math.abs(v.bulge ?? 0) > 1e-9) {
    result.outgoing = 'arc'
    result.arcBulge = v.bulge
  } else if (next) {
    result.outgoing = 'line'
  }
  if (v.handleIn) result.handleIn = { ...v.handleIn }
  if (v.handleOut) result.handleOut = { ...v.handleOut }
  return result
}

export function draftPathVertexToPolyline(v: PathVertex): PolylineVertex {
  const result: PolylineVertex = { x: v.x, y: v.y }
  if (v.outgoing === 'arc' && v.arcBulge !== undefined) {
    result.bulge = v.arcBulge
    result.outgoing = 'arc'
    result.arcBulge = v.arcBulge
  } else if (v.outgoing && v.outgoing !== 'line') {
    result.outgoing = v.outgoing
  }
  if (v.handleIn) result.handleIn = { ...v.handleIn }
  if (v.handleOut) result.handleOut = { ...v.handleOut }
  return result
}

/** 草稿线/开放多段线 → PathVertex 列表 */
export function draftEntityToPath(
  entity: CadEntity,
): { vertices: PathVertex[]; closed: boolean } | null {
  switch (entity.type) {
    case 'line':
    case 'constructionLine':
      return {
        closed: false,
        vertices: [
          { x: entity.start.x, y: entity.start.y, outgoing: 'line' },
          { x: entity.end.x, y: entity.end.y, outgoing: 'line' },
        ],
      }
    case 'polyline':
      return {
        closed: entity.closed,
        vertices: entity.vertices.map((v, i) => {
          const next = entity.closed
            ? entity.vertices[(i + 1) % entity.vertices.length]
            : entity.vertices[i + 1]
          return polylineVertexToDraftPathVertex(v, next)
        }),
      }
    default:
      return null
  }
}

function entityStyle(entity: CadEntity): Pick<CadEntity, 'color' | 'lineWeight' | 'lineStyle'> {
  return {
    color: entity.color,
    lineWeight: entity.lineWeight,
    lineStyle: entity.lineStyle,
  }
}

/** PathVertex 写回草稿实体（必要时 line → polyline） */
export function updateDraftEntityPath(
  entity: CadEntity,
  vertices: PathVertex[],
  closed: boolean,
): CadEntity {
  const style = entityStyle(entity)
  const polyVertices = vertices.map(draftPathVertexToPolyline)

  if (
    (entity.type === 'line' || entity.type === 'constructionLine') &&
    vertices.length === 2 &&
    !hasCurveMetadata(vertices) &&
    !closed
  ) {
    return {
      ...entity,
      start: { x: vertices[0]!.x, y: vertices[0]!.y },
      end: { x: vertices[1]!.x, y: vertices[1]!.y },
    }
  }

  const polyline: PolylineEntity = {
    id: entity.id,
    type: 'polyline',
    layerId: entity.layerId,
    vertices: polyVertices,
    closed,
    ...style,
  }
  return polyline
}

export function nearestDraftPathEdge(
  x: number,
  y: number,
  vertices: PathVertex[],
  closed: boolean,
): { edgeIndex: number; point: Point2D; distSq: number } {
  if (!closed && vertices.length >= 2) {
    return nearestOpenPathEdge(x, y, vertices)
  }
  return nearestPathEdge(x, y, vertices)
}

export function findDraftEdgeInsertPoint(
  x: number,
  y: number,
  vertices: PathVertex[],
  closed: boolean,
  options?: {
    edgeTolerance?: number
    vertexAvoid?: number
    endpointMinRatio?: number
  },
): { edgeIndex: number; point: Point2D; vertexIndex: number } | null {
  if (!closed && vertices.length >= 2) {
    return findOpenEdgeInsertPoint(x, y, vertices, options)
  }
  return findEdgeInsertPoint(x, y, vertices, options)
}

export function nearestOpenPathEdge(
  x: number,
  y: number,
  vertices: PathVertex[],
): { edgeIndex: number; point: Point2D; distSq: number } {
  let bestDistSq = Infinity
  let bestIndex = 0
  let bestPoint: Point2D = vertices[0] ?? { x, y }

  const sampleSegment = (ax: number, ay: number, bx: number, by: number, edgeIndex: number) => {
    const dx = bx - ax
    const dy = by - ay
    const lenSq = dx * dx + dy * dy || 1
    let t = ((x - ax) * dx + (y - ay) * dy) / lenSq
    t = Math.max(0, Math.min(1, t))
    const px = ax + t * dx
    const py = ay + t * dy
    const dSq = (x - px) ** 2 + (y - py) ** 2
    if (dSq < bestDistSq) {
      bestDistSq = dSq
      bestIndex = edgeIndex
      bestPoint = { x: px, y: py }
    }
  }

  const edgeCount = Math.max(0, vertices.length - 1)
  for (let i = 0; i < edgeCount; i++) {
    const polyline = sampleEdgePolyline(vertices, i, false, 16)
    for (let j = 1; j < polyline.length; j++) {
      const a = polyline[j - 1]!
      const b = polyline[j]!
      sampleSegment(a.x, a.y, b.x, b.y, i)
    }
  }

  return { edgeIndex: bestIndex, point: bestPoint, distSq: bestDistSq }
}

export function findOpenEdgeInsertPoint(
  x: number,
  y: number,
  vertices: PathVertex[],
  options: {
    edgeTolerance?: number
    vertexAvoid?: number
    endpointMinRatio?: number
  } = {},
): { edgeIndex: number; point: Point2D; vertexIndex: number } | null {
  const {
    edgeTolerance = 3,
    vertexAvoid = 2.5,
    endpointMinRatio = 0.08,
  } = options

  if (vertices.length < 2) return null

  for (const v of vertices) {
    if (Math.hypot(x - v.x, y - v.y) < vertexAvoid) return null
  }

  const hit = nearestOpenPathEdge(x, y, vertices)
  if (hit.distSq > edgeTolerance * edgeTolerance) return null

  const from = vertices[hit.edgeIndex]!
  const to = vertices[hit.edgeIndex + 1]!
  const edgeLen = Math.hypot(to.x - from.x, to.y - from.y)
  if (edgeLen < 1e-6) return null

  const dFrom = Math.hypot(hit.point.x - from.x, hit.point.y - from.y)
  const dTo = Math.hypot(hit.point.x - to.x, hit.point.y - to.y)
  const minDist = edgeLen * endpointMinRatio
  if (dFrom < minDist || dTo < minDist) return null

  return {
    edgeIndex: hit.edgeIndex,
    point: hit.point,
    vertexIndex: hit.edgeIndex + 1,
  }
}

export function mutateDraftPathVertices(
  entity: CadEntity,
  transform: (vertices: PathVertex[], closed: boolean) => PathVertex[],
): CadEntity | null {
  const path = draftEntityToPath(entity)
  if (!path) return null
  const nextVertices = transform(path.vertices, path.closed)
  return updateDraftEntityPath(entity, nextVertices, path.closed)
}

export function insertDraftPathVertex(
  entity: CadEntity,
  edgeIndex: number,
  point: Point2D,
): CadEntity | null {
  return mutateDraftPathVertices(entity, (vertices) =>
    insertVertexOnPathEdge(vertices, edgeIndex, point),
  )
}

export function moveDraftPathVertex(
  entity: CadEntity,
  vertexIndex: number,
  x: number,
  y: number,
): CadEntity | null {
  return mutateDraftPathVertices(entity, (vertices) =>
    moveVertex(vertices, vertexIndex, x, y),
  )
}

export function moveDraftPointPickVertex(
  entity: CadEntity,
  vertexIndex: number,
  x: number,
  y: number,
): CadEntity | null {
  return mutateDraftPathVertices(entity, (vertices) =>
    movePointPickVertex(vertices, vertexIndex, x, y),
  )
}

export function setDraftPathEdgeMode(
  entity: CadEntity,
  edgeIndex: number,
  mode: CurveMode,
  options?: { toggle?: boolean },
): CadEntity | null {
  return mutateDraftPathVertices(entity, (vertices) => {
    const current = getEdgeModeAt(vertices, edgeIndex)
    const nextMode = options?.toggle && current === mode ? 'line' : mode
    if (nextMode === current) return vertices
    return setEdgeMode(vertices, edgeIndex, nextMode)
  })
}

export function updateDraftPathHandle(
  entity: CadEntity,
  vertexIndex: number,
  kind: 'in' | 'out',
  x: number,
  y: number,
): CadEntity | null {
  return mutateDraftPathVertices(entity, (vertices) =>
    updateHandle(vertices, vertexIndex, kind, x, y),
  )
}

export function updateDraftPathArcBulge(
  entity: CadEntity,
  edgeIndex: number,
  bulge: number,
): CadEntity | null {
  return mutateDraftPathVertices(entity, (vertices) =>
    updateArcBulge(vertices, edgeIndex, bulge),
  )
}

export function getDraftPathEdgeMode(entity: CadEntity, edgeIndex: number): CurveMode | null {
  const path = draftEntityToPath(entity)
  if (!path) return null
  return getEdgeModeAt(path.vertices, edgeIndex)
}
