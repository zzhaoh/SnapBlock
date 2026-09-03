import type { Point2D } from '../types.js'
import type {
  ArcEntity,
  CadEntity,
  CircleEntity,
  ConstructionLineEntity,
  LineEntity,
  PatternPieceEntity,
  PointEntity,
  PolylineEntity,
  PolylineVertex,
} from './types.js'
import { DEFAULT_LAYER_IDS } from './types.js'

let entityCounter = 0

export function createEntityId(prefix = 'ent'): string {
  entityCounter += 1
  return `${prefix}-${entityCounter}`
}

export function cloneEntity(entity: CadEntity): CadEntity {
  try {
    return structuredClone(entity)
  } catch {
    // Pinia/Vue reactive Proxy 无法 structuredClone，降级为 JSON 深拷贝
    return JSON.parse(JSON.stringify(entity)) as CadEntity
  }
}

export function cloneEntities(entities: CadEntity[]): CadEntity[] {
  return entities.map(cloneEntity)
}

/** 实体包围盒（cm） */
export function entityBoundingBox(entity: CadEntity): {
  minX: number
  minY: number
  maxX: number
  maxY: number
} {
  const points = entitySnapPoints(entity, ['endpoint', 'center'])
  if (points.length === 0) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0 }
  }
  const xs = points.map((p) => p.x)
  const ys = points.map((p) => p.y)
  return {
    minX: Math.min(...xs),
    minY: Math.min(...ys),
    maxX: Math.max(...xs),
    maxY: Math.max(...ys),
  }
}

export function polylineToPoints(vertices: PolylineVertex[], closed: boolean): Point2D[] {
  const pts = vertices.map((v) => ({ x: v.x, y: v.y }))
  if (closed && pts.length > 0) pts.push({ ...pts[0]! })
  return pts
}

/** 从实体提取捕捉候选点 */
export function entitySnapPoints(
  entity: CadEntity,
  modes: ('endpoint' | 'midpoint' | 'center' | 'nearest')[],
): Point2D[] {
  const result: Point2D[] = []

  switch (entity.type) {
    case 'point':
      if (modes.includes('endpoint')) result.push(entity.position)
      break

    case 'line':
    case 'constructionLine':
      if (modes.includes('endpoint')) {
        result.push(entity.start, entity.end)
      }
      if (modes.includes('midpoint')) {
        result.push({
          x: (entity.start.x + entity.end.x) / 2,
          y: (entity.start.y + entity.end.y) / 2,
        })
      }
      if (modes.includes('nearest')) {
        result.push(entity.start, entity.end)
      }
      break

    case 'arc':
      if (modes.includes('center')) result.push(entity.center)
      if (modes.includes('endpoint')) {
        result.push(
          arcEndpoint(entity.center, entity.radius, entity.startAngle),
          arcEndpoint(entity.center, entity.radius, entity.endAngle),
        )
      }
      if (modes.includes('midpoint')) {
        const midAngle = arcMidAngle(entity)
        result.push(arcEndpoint(entity.center, entity.radius, midAngle))
      }
      break

    case 'circle':
      if (modes.includes('center')) result.push(entity.center)
      break

    case 'polyline':
    case 'patternPiece': {
      const verts = entity.vertices
      if (modes.includes('endpoint')) {
        for (const v of verts) result.push({ x: v.x, y: v.y })
      }
      if (modes.includes('midpoint')) {
        const n = verts.length
        const edgeCount = entity.closed ? n : n - 1
        for (let i = 0; i < edgeCount; i++) {
          const a = verts[i]!
          const b = verts[(i + 1) % n]!
          if (Math.abs(a.bulge ?? 0) < 1e-9) {
            result.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
          } else {
            const mid = bulgeArcMidpoint(a, b, a.bulge ?? 0)
            result.push(mid)
          }
        }
      }
      break
    }
  }

  return result
}

function arcEndpoint(center: Point2D, radius: number, angle: number): Point2D {
  return { x: center.x + radius * Math.cos(angle), y: center.y + radius * Math.sin(angle) }
}

function arcMidAngle(arc: ArcEntity): number {
  let start = arc.startAngle
  let end = arc.endAngle
  const ccw = arc.counterClockwise !== false
  if (ccw) {
    if (end < start) end += Math.PI * 2
    return (start + end) / 2
  }
  if (start < end) start += Math.PI * 2
  return (start + end) / 2
}

function bulgeArcMidpoint(from: PolylineVertex, to: PolylineVertex, bulge: number): Point2D {
  const mid = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }
  if (Math.abs(bulge) < 1e-9) return mid
  const dx = to.x - from.x
  const dy = to.y - from.y
  const chord = Math.hypot(dx, dy)
  const sagitta = (bulge * chord) / 2
  const nx = -dy / chord
  const ny = dx / chord
  return { x: mid.x + nx * sagitta, y: mid.y + ny * sagitta }
}

/** 点到实体的最近距离与最近点 */
export function nearestPointOnEntity(
  entity: CadEntity,
  x: number,
  y: number,
): { point: Point2D; distSq: number } {
  switch (entity.type) {
    case 'line':
    case 'constructionLine':
      return nearestOnSegment(x, y, entity.start, entity.end)

    case 'circle':
      return nearestOnCircle(x, y, entity.center, entity.radius)

    case 'arc':
      return nearestOnArc(x, y, entity)

    case 'polyline':
    case 'patternPiece':
      return nearestOnPolyline(x, y, entity.vertices, entity.closed)

    case 'point':
      return {
        point: entity.position,
        distSq: (x - entity.position.x) ** 2 + (y - entity.position.y) ** 2,
      }

    default:
      return { point: { x, y }, distSq: Infinity }
  }
}

function nearestOnSegment(
  x: number,
  y: number,
  a: Point2D,
  b: Point2D,
): { point: Point2D; distSq: number } {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const lenSq = dx * dx + dy * dy || 1
  let t = ((x - a.x) * dx + (y - a.y) * dy) / lenSq
  t = Math.max(0, Math.min(1, t))
  const px = a.x + t * dx
  const py = a.y + t * dy
  return { point: { x: px, y: py }, distSq: (x - px) ** 2 + (y - py) ** 2 }
}

function nearestOnCircle(
  x: number,
  y: number,
  center: Point2D,
  radius: number,
): { point: Point2D; distSq: number } {
  const dx = x - center.x
  const dy = y - center.y
  const dist = Math.hypot(dx, dy) || 1
  const px = center.x + (dx / dist) * radius
  const py = center.y + (dy / dist) * radius
  return { point: { x: px, y: py }, distSq: (x - px) ** 2 + (y - py) ** 2 }
}

function nearestOnArc(
  x: number,
  y: number,
  arc: ArcEntity,
): { point: Point2D; distSq: number } {
  const circleNearest = nearestOnCircle(x, y, arc.center, arc.radius)
  const angle = Math.atan2(circleNearest.point.y - arc.center.y, circleNearest.point.x - arc.center.x)
  if (angleInArc(angle, arc)) return circleNearest

  const start = arcEndpoint(arc.center, arc.radius, arc.startAngle)
  const end = arcEndpoint(arc.center, arc.radius, arc.endAngle)
  const dStart = (x - start.x) ** 2 + (y - start.y) ** 2
  const dEnd = (x - end.x) ** 2 + (y - end.y) ** 2
  return dStart <= dEnd
    ? { point: start, distSq: dStart }
    : { point: end, distSq: dEnd }
}

function angleInArc(angle: number, arc: ArcEntity): boolean {
  let a = normalizeAngle(angle)
  let start = normalizeAngle(arc.startAngle)
  let end = normalizeAngle(arc.endAngle)
  const ccw = arc.counterClockwise !== false

  if (ccw) {
    if (end < start) end += Math.PI * 2
    if (a < start) a += Math.PI * 2
    return a >= start && a <= end
  }
  if (start < end) start += Math.PI * 2
  if (a < end) a += Math.PI * 2
  return a <= start && a >= end
}

function normalizeAngle(a: number): number {
  const twoPi = Math.PI * 2
  return ((a % twoPi) + twoPi) % twoPi
}

function nearestOnPolyline(
  x: number,
  y: number,
  vertices: PolylineVertex[],
  closed: boolean,
): { point: Point2D; distSq: number } {
  let best = { point: { x, y }, distSq: Infinity }
  const n = vertices.length
  const edgeCount = closed ? n : n - 1

  for (let i = 0; i < edgeCount; i++) {
    const a = vertices[i]!
    const b = vertices[(i + 1) % n]!
    const candidate = nearestOnSegment(x, y, a, b)
    if (candidate.distSq < best.distSq) best = candidate
  }
  return best
}

export function createLineEntity(
  start: Point2D,
  end: Point2D,
  layerId: string,
  overrides: Partial<Omit<LineEntity, 'type' | 'id' | 'start' | 'end' | 'layerId'>> = {},
): LineEntity {
  return {
    id: createEntityId('line'),
    type: 'line',
    layerId,
    start,
    end,
    ...overrides,
  }
}

export function createConstructionLineEntity(
  start: Point2D,
  end: Point2D,
  layerId: string,
): ConstructionLineEntity {
  return {
    id: createEntityId('cl'),
    type: 'constructionLine',
    layerId,
    start,
    end,
    lineStyle: 'construction',
  }
}

/** AAMA L6 对称轴（镜像参考线） */
export function createMirrorLineEntity(start: Point2D, end: Point2D): ConstructionLineEntity {
  return {
    id: createEntityId('mirror'),
    type: 'constructionLine',
    layerId: DEFAULT_LAYER_IDS.mirror,
    start,
    end,
    color: '#c9184a',
    lineStyle: 'dashed',
    lineWeight: 0.18,
  }
}

export function createPolylineEntity(
  vertices: PolylineVertex[],
  closed: boolean,
  layerId: string,
  overrides: Partial<Omit<PolylineEntity, 'type' | 'id' | 'vertices' | 'closed' | 'layerId'>> = {},
): PolylineEntity {
  return {
    id: createEntityId('pl'),
    type: 'polyline',
    layerId,
    vertices: vertices.map((v) => ({ ...v })),
    closed,
    ...overrides,
  }
}

export function createPatternPieceEntity(
  pieceId: string,
  name: string,
  vertices: PolylineVertex[],
  layerId: string,
  overrides: Partial<
    Omit<PatternPieceEntity, 'type' | 'id' | 'pieceId' | 'name' | 'vertices' | 'closed' | 'layerId'>
  > = {},
): PatternPieceEntity {
  return {
    id: createEntityId('piece'),
    type: 'patternPiece',
    pieceId,
    name,
    layerId,
    vertices: vertices.map((v) => ({ ...v })),
    closed: true,
    ...overrides,
  }
}

export function createPointEntity(position: Point2D, layerId: string): PointEntity {
  return { id: createEntityId('pt'), type: 'point', layerId, position }
}

export function createCircleEntity(
  center: Point2D,
  radius: number,
  layerId: string,
): CircleEntity {
  return { id: createEntityId('circ'), type: 'circle', layerId, center, radius }
}

export function createArcEntity(
  center: Point2D,
  radius: number,
  startAngle: number,
  endAngle: number,
  layerId: string,
  counterClockwise = true,
): ArcEntity {
  return {
    id: createEntityId('arc'),
    type: 'arc',
    layerId,
    center,
    radius,
    startAngle,
    endAngle,
    counterClockwise,
  }
}
