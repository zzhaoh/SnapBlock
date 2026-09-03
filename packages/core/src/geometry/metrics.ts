import type { CurveMode, PathVertex, Point2D } from '../types.js'
import { getArcGeometry, getEdgeMode, sampleEdgePolyline } from './path.js'

export interface EdgeMetrics {
  edgeIndex: number
  mode: CurveMode
  length: number
  midpoint: Point2D
  labelOffset: Point2D
  radius?: number
  arcAngleDeg?: number
}

export interface VertexMetrics {
  vertexIndex: number
  interiorAngleDeg: number
  position: Point2D
  labelOffset: Point2D
}

export interface PiecePrecisionMetrics {
  edges: EdgeMetrics[]
  vertices: VertexMetrics[]
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

function hypot(dx: number, dy: number): number {
  return Math.hypot(dx, dy)
}

function normalize(v: Point2D): Point2D {
  const len = hypot(v.x, v.y)
  if (len < 1e-9) return { x: 1, y: 0 }
  return { x: v.x / len, y: v.y / len }
}

export function polylineLength(points: Point2D[]): number {
  let length = 0
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!
    const b = points[i]!
    length += hypot(b.x - a.x, b.y - a.y)
  }
  return length
}

export function pointAlongPolyline(points: Point2D[], targetLength: number): Point2D {
  if (points.length === 0) return { x: 0, y: 0 }
  if (points.length === 1 || targetLength <= 0) return { ...points[0]! }

  let walked = 0
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!
    const b = points[i]!
    const segLen = hypot(b.x - a.x, b.y - a.y)
    if (walked + segLen >= targetLength || i === points.length - 1) {
      const t = segLen < 1e-9 ? 0 : (targetLength - walked) / segLen
      return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) }
    }
    walked += segLen
  }
  return { ...points[points.length - 1]! }
}

function polylineMidpointInfo(points: Point2D[]): { point: Point2D; normal: Point2D } {
  const total = polylineLength(points)
  const point = pointAlongPolyline(points, total / 2)

  let walked = 0
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!
    const b = points[i]!
    const segLen = hypot(b.x - a.x, b.y - a.y)
    if (walked + segLen >= total / 2 - 1e-9 || i === points.length - 1) {
      const tangent = normalize({ x: b.x - a.x, y: b.y - a.y })
      return { point, normal: { x: -tangent.y, y: tangent.x } }
    }
    walked += segLen
  }

  return { point, normal: { x: 0, y: -1 } }
}

function offsetPoint(point: Point2D, normal: Point2D, distance: number): Point2D {
  return {
    x: point.x + normal.x * distance,
    y: point.y + normal.y * distance,
  }
}

export function edgeLength(vertices: PathVertex[], edgeIndex: number, closed = true): number {
  const n = vertices.length
  const from = vertices[edgeIndex]!
  const to = vertices[(edgeIndex + 1) % n]!
  const mode = getEdgeMode(from)

  if (mode === 'line') {
    return hypot(to.x - from.x, to.y - from.y)
  }

  if (mode === 'arc') {
    const arc = getArcGeometry(from, to, from.arcBulge ?? 0.25)
    if (arc) return arc.arcLength
  }

  return polylineLength(sampleEdgePolyline(vertices, edgeIndex, closed, 24))
}

export function tangentAtVertex(vertices: PathVertex[], index: number, side: 'in' | 'out'): Point2D {
  const n = vertices.length
  const v = vertices[index]!
  const prev = vertices[(index - 1 + n) % n]!
  const next = vertices[(index + 1) % n]!

  if (side === 'in') {
    const incomingMode = getEdgeMode(prev)
    if (incomingMode === 'cubic' && v.handleIn) {
      return { x: v.x - v.handleIn.x, y: v.y - v.handleIn.y }
    }
    if (incomingMode === 'quadratic') {
      const cp = prev.handleOut ?? {
        x: lerp(prev.x, v.x, 0.5),
        y: lerp(prev.y, v.y, 0.5),
      }
      return { x: v.x - cp.x, y: v.y - cp.y }
    }
    return { x: v.x - prev.x, y: v.y - prev.y }
  }

  const outgoingMode = getEdgeMode(v)
  if (outgoingMode === 'cubic' && v.handleOut) {
    return { x: v.handleOut.x - v.x, y: v.handleOut.y - v.y }
  }
  if (outgoingMode === 'quadratic' && v.handleOut) {
    return { x: v.handleOut.x - v.x, y: v.handleOut.y - v.y }
  }
  return { x: next.x - v.x, y: next.y - v.y }
}

export function vertexInteriorAngleDeg(
  vertices: PathVertex[],
  index: number,
  _closed = true,
): number {
  const incoming = normalize(tangentAtVertex(vertices, index, 'in'))
  const outgoing = normalize(tangentAtVertex(vertices, index, 'out'))
  const cross = incoming.x * outgoing.y - incoming.y * outgoing.x
  const dot = incoming.x * outgoing.x + incoming.y * outgoing.y
  const turn = Math.atan2(cross, dot)
  const interior = Math.PI - turn
  const deg = (interior * 180) / Math.PI
  return Math.max(0, Math.min(360, deg))
}

export function getEdgeMetrics(
  vertices: PathVertex[],
  edgeIndex: number,
  closed = true,
  labelOffsetDistance = 0.8,
): EdgeMetrics {
  const n = vertices.length
  const from = vertices[edgeIndex]!
  const to = vertices[(edgeIndex + 1) % n]!
  const mode = getEdgeMode(from)
  const polyline = sampleEdgePolyline(vertices, edgeIndex, closed, 24)
  const { point, normal } = polylineMidpointInfo(polyline)

  const metrics: EdgeMetrics = {
    edgeIndex,
    mode,
    length: edgeLength(vertices, edgeIndex, closed),
    midpoint: point,
    labelOffset: offsetPoint(point, normal, labelOffsetDistance),
  }

  if (mode === 'arc') {
    const arc = getArcGeometry(from, to, from.arcBulge ?? 0.25)
    if (arc) {
      metrics.radius = arc.radius
      metrics.arcAngleDeg = arc.arcAngleDeg
      metrics.length = arc.arcLength
    }
  }

  return metrics
}

export function getVertexMetrics(
  vertices: PathVertex[],
  index: number,
  closed = true,
  labelOffsetDistance = 0.8,
): VertexMetrics {
  const v = vertices[index]!
  const incoming = normalize(tangentAtVertex(vertices, index, 'in'))
  const outgoing = normalize(tangentAtVertex(vertices, index, 'out'))
  const bisector = normalize({ x: incoming.x + outgoing.x, y: incoming.y + outgoing.y })
  const interior = vertexInteriorAngleDeg(vertices, index, closed)
  const outward =
    interior > 180
      ? { x: -bisector.x, y: -bisector.y }
      : { x: bisector.x, y: bisector.y }

  return {
    vertexIndex: index,
    interiorAngleDeg: interior,
    position: { x: v.x, y: v.y },
    labelOffset: offsetPoint({ x: v.x, y: v.y }, outward, labelOffsetDistance),
  }
}

export function getPiecePrecisionMetrics(
  vertices: PathVertex[],
  closed = true,
): PiecePrecisionMetrics {
  const edgeCount = closed ? vertices.length : Math.max(0, vertices.length - 1)
  const edges: EdgeMetrics[] = []
  for (let i = 0; i < edgeCount; i++) {
    edges.push(getEdgeMetrics(vertices, i, closed))
  }

  const vertexMetrics: VertexMetrics[] = vertices.map((_, i) =>
    getVertexMetrics(vertices, i, closed),
  )

  return { edges, vertices: vertexMetrics }
}

const MODE_LABEL: Record<CurveMode, string> = {
  line: '直线',
  quadratic: '二次',
  cubic: '三次',
  arc: '圆弧',
  spline: '样条',
}

export function formatLength(value: number, digits = 1): string {
  return `${value.toFixed(digits)} cm`
}

export function formatAngle(value: number, digits = 1): string {
  return `${value.toFixed(digits)}°`
}

export function formatEdgeMetricLabel(metrics: EdgeMetrics): string {
  const lengthText = formatLength(metrics.length)
  if (metrics.mode === 'line') return lengthText
  if (metrics.mode === 'arc' && metrics.radius !== undefined && metrics.arcAngleDeg !== undefined) {
    return `${lengthText} · R ${metrics.radius.toFixed(1)} cm · ${formatAngle(metrics.arcAngleDeg)}`
  }
  return `${lengthText} · ${MODE_LABEL[metrics.mode]}`
}

export function formatVertexMetricLabel(metrics: VertexMetrics): string {
  return formatAngle(metrics.interiorAngleDeg)
}
