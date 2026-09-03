import type { CurveMode, PathVertex, Point2D } from '../types.js'

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

export function getEdgeMode(from: PathVertex): CurveMode {
  return from.outgoing ?? 'line'
}

export function isEdgeCurved(from: PathVertex, _to?: PathVertex): boolean {
  return getEdgeMode(from) !== 'line'
}

function cubicAt(t: number, p0: Point2D, p1: Point2D, p2: Point2D, p3: Point2D): Point2D {
  const u = 1 - t
  return {
    x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
    y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
  }
}

function quadAt(t: number, p0: Point2D, cp: Point2D, p1: Point2D): Point2D {
  const u = 1 - t
  return {
    x: u * u * p0.x + 2 * u * t * cp.x + t * t * p1.x,
    y: u * u * p0.y + 2 * u * t * cp.y + t * t * p1.y,
  }
}

/** Catmull-Rom 样条段：从 P1 到 P2，端点 P0/P3 用于切线 */
function catmullRomAt(t: number, p0: Point2D, p1: Point2D, p2: Point2D, p3: Point2D): Point2D {
  const t2 = t * t
  const t3 = t2 * t
  return {
    x:
      0.5 *
      (2 * p1.x +
        (-p0.x + p2.x) * t +
        (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
        (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    y:
      0.5 *
      (2 * p1.y +
        (-p0.y + p2.y) * t +
        (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
        (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
  }
}

function vertexAt(vertices: PathVertex[], index: number, closed: boolean): Point2D {
  const n = vertices.length
  if (index < 0 || index >= n) {
    if (!closed) return vertices[Math.max(0, Math.min(n - 1, index))]!
    return vertices[((index % n) + n) % n]!
  }
  return vertices[index]!
}

/** 圆弧 SVG A 命令参数 */
function arcSvgParams(from: Point2D, to: Point2D, bulge: number) {
  const dx = to.x - from.x
  const dy = to.y - from.y
  const chord = Math.hypot(dx, dy)
  if (chord < 1e-9 || Math.abs(bulge) < 1e-9) return null

  const theta = 4 * Math.atan(bulge)
  const radius = chord / (2 * Math.sin(theta / 2))
  const sweep = bulge > 0 ? 1 : 0
  const largeArc = Math.abs(theta) > Math.PI ? 1 : 0
  return { radius: Math.abs(radius), largeArc, sweep }
}

export function arcMidpoint(from: Point2D, to: Point2D, bulge: number): Point2D {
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

export function bulgeFromMidpoint(from: Point2D, to: Point2D, mid: Point2D): number {
  const dx = to.x - from.x
  const dy = to.y - from.y
  const chord = Math.hypot(dx, dy)
  if (chord < 1e-9) return 0
  const mx = (from.x + to.x) / 2
  const my = (from.y + to.y) / 2
  const nx = -dy / chord
  const ny = dx / chord
  const sagitta = (mid.x - mx) * nx + (mid.y - my) * ny
  return (2 * sagitta) / chord
}

function sampleEdge(
  vertices: PathVertex[],
  edgeIndex: number,
  closed: boolean,
  steps: number,
  emit: (p: Point2D) => void,
) {
  const n = vertices.length
  const from = vertices[edgeIndex]!
  const to = vertices[(edgeIndex + 1) % n]!
  const mode = getEdgeMode(from)

  if (mode === 'line') {
    emit(to)
    return
  }

  if (mode === 'quadratic') {
    const cp = from.handleOut ?? { x: lerp(from.x, to.x, 0.5), y: lerp(from.y, to.y, 0.5) }
    for (let s = 1; s <= steps; s++) emit(quadAt(s / steps, from, cp, to))
    return
  }

  if (mode === 'cubic') {
    const cp1 = from.handleOut ?? from
    const cp2 = to.handleIn ?? to
    for (let s = 1; s <= steps; s++) emit(cubicAt(s / steps, from, cp1, cp2, to))
    return
  }

  if (mode === 'arc') {
    const bulge = from.arcBulge ?? 0.25
    const params = arcSvgParams(from, to, bulge)
    if (!params) {
      emit(to)
      return
    }
    const { radius, sweep } = params
    const sign = bulge > 0 ? 1 : -1
    const mx = (from.x + to.x) / 2
    const my = (from.y + to.y) / 2
    const dx = to.x - from.x
    const dy = to.y - from.y
    const chord = Math.hypot(dx, dy)
    const sagitta = (bulge * chord) / 2
    const nx = -dy / chord
    const ny = dx / chord
    const cx = mx + nx * (sagitta - radius * sign)
    const cy = my + ny * (sagitta - radius * sign)
    let startAngle = Math.atan2(from.y - cy, from.x - cx)
    let endAngle = Math.atan2(to.y - cy, to.x - cx)
    if (sweep === 0 && endAngle > startAngle) endAngle -= Math.PI * 2
    if (sweep === 1 && endAngle < startAngle) endAngle += Math.PI * 2
    for (let s = 1; s <= steps; s++) {
      const t = s / steps
      const ang = startAngle + (endAngle - startAngle) * t
      emit({ x: cx + radius * Math.cos(ang), y: cy + radius * Math.sin(ang) })
    }
    return
  }

  if (mode === 'spline') {
    const p0 = vertexAt(vertices, edgeIndex - 1, closed)
    const p1 = from
    const p2 = to
    const p3 = vertexAt(vertices, edgeIndex + 2, closed)
    for (let s = 1; s <= steps; s++) emit(catmullRomAt(s / steps, p0, p1, p2, p3))
  }
}

function appendEdgePath(d: string, vertices: PathVertex[], edgeIndex: number, closed: boolean): string {
  const n = vertices.length
  const from = vertices[edgeIndex]!
  const to = vertices[(edgeIndex + 1) % n]!
  const mode = getEdgeMode(from)

  if (mode === 'line') return `${d} L ${to.x} ${to.y}`

  if (mode === 'quadratic') {
    const cp = from.handleOut ?? { x: lerp(from.x, to.x, 0.5), y: lerp(from.y, to.y, 0.5) }
    return `${d} Q ${cp.x} ${cp.y} ${to.x} ${to.y}`
  }

  if (mode === 'cubic') {
    const cp1 = from.handleOut ?? from
    const cp2 = to.handleIn ?? to
    return `${d} C ${cp1.x} ${cp1.y} ${cp2.x} ${cp2.y} ${to.x} ${to.y}`
  }

  if (mode === 'arc') {
    const bulge = from.arcBulge ?? 0.25
    const params = arcSvgParams(from, to, bulge)
    if (!params) return `${d} L ${to.x} ${to.y}`
    const { radius, largeArc, sweep } = params
    return `${d} A ${radius} ${radius} 0 ${largeArc} ${sweep} ${to.x} ${to.y}`
  }

  if (mode === 'spline') {
    const flat: Point2D[] = []
    sampleEdge(vertices, edgeIndex, closed, 12, (p) => flat.push(p))
    return flat.reduce((acc, p) => `${acc} L ${p.x} ${p.y}`, d)
  }

  return d
}

/** 构建 SVG/Konva Path 的 d 属性 */
export function buildPathData(vertices: PathVertex[], closed = true): string {
  if (vertices.length === 0) return ''
  const first = vertices[0]!
  let d = `M ${first.x} ${first.y}`

  const edgeCount = closed ? vertices.length : vertices.length - 1
  for (let i = 0; i < edgeCount; i++) {
    d = appendEdgePath(d, vertices, i, closed)
  }

  if (closed) d += ' Z'
  return d
}

/** 将路径 flatten 为折线 */
export function flattenVertices(vertices: PathVertex[], closed = true, steps = 16): Point2D[] {
  if (vertices.length === 0) return []
  const result: Point2D[] = [{ x: vertices[0]!.x, y: vertices[0]!.y }]
  const edgeCount = closed ? vertices.length : vertices.length - 1
  for (let i = 0; i < edgeCount; i++) {
    sampleEdge(vertices, i, closed, steps, (p) => result.push(p))
  }
  return result
}

function stripCurveFields(v: PathVertex): PathVertex {
  const { handleIn: _a, handleOut: _b, arcBulge: _c, ...rest } = v
  return { ...rest, outgoing: 'line' as CurveMode }
}

function defaultFromParams(from: Point2D, to: Point2D, mode: CurveMode): Partial<PathVertex> {
  switch (mode) {
    case 'quadratic':
      // 控制柄在弦上 → 几何仍为直线，拖柄后才弯曲
      return {
        outgoing: mode,
        handleOut: { x: lerp(from.x, to.x, 0.5), y: lerp(from.y, to.y, 0.5) },
      }
    case 'cubic':
      return {
        outgoing: mode,
        handleOut: { x: lerp(from.x, to.x, 1 / 3), y: lerp(from.y, to.y, 1 / 3) },
      }
    case 'arc':
      return { outgoing: mode, arcBulge: 0.25 }
    case 'spline':
      return { outgoing: mode }
    default:
      return { outgoing: 'line' }
  }
}

/** 设置边的曲线类型并初始化默认参数 */
export function setEdgeMode(vertices: PathVertex[], edgeIndex: number, mode: CurveMode): PathVertex[] {
  const n = vertices.length
  const from = vertices[edgeIndex]!
  const to = vertices[(edgeIndex + 1) % n]!
  const nextIndex = (edgeIndex + 1) % n

  if (mode === 'line') {
    return vertices.map((v, i) => {
      if (i === edgeIndex) return stripCurveFields(v)
      if (i === nextIndex) {
        const { handleIn: _, ...rest } = v
        return rest
      }
      return { ...v }
    })
  }

  const fromPatch = defaultFromParams(from, to, mode)

  return vertices.map((v, i) => {
    if (i === edgeIndex) {
      const { handleIn: _, handleOut: __, arcBulge: ___, outgoing: ____, ...base } = v
      return { ...base, ...fromPatch }
    }
    if (i === nextIndex && mode === 'cubic') {
      return {
        ...v,
        handleIn: { x: lerp(from.x, to.x, 2 / 3), y: lerp(from.y, to.y, 2 / 3) },
      }
    }
    if (i === nextIndex) {
      const { handleIn: _, ...rest } = v
      return rest
    }
    return { ...v }
  })
}

/** @deprecated 使用 setEdgeMode(..., 'cubic') */
export function curveEdge(vertices: PathVertex[], edgeIndex: number): PathVertex[] {
  return setEdgeMode(vertices, edgeIndex, 'cubic')
}

/** @deprecated 使用 setEdgeMode(..., 'line') */
export function straightenEdge(vertices: PathVertex[], edgeIndex: number): PathVertex[] {
  return setEdgeMode(vertices, edgeIndex, 'line')
}

export function cloneVertex(v: PathVertex): PathVertex {
  return {
    x: v.x,
    y: v.y,
    ...(v.structurePointId ? { structurePointId: v.structurePointId } : {}),
    ...(v.outgoing ? { outgoing: v.outgoing } : {}),
    ...(v.arcBulge !== undefined ? { arcBulge: v.arcBulge } : {}),
    ...(v.handleIn ? { handleIn: { ...v.handleIn } } : {}),
    ...(v.handleOut ? { handleOut: { ...v.handleOut } } : {}),
  }
}

export function cloneVertices(vertices: PathVertex[]): PathVertex[] {
  return vertices.map(cloneVertex)
}

export function translateVertices(vertices: PathVertex[], dx: number, dy: number): PathVertex[] {
  return vertices.map((v) => ({
    x: v.x + dx,
    y: v.y + dy,
    ...(v.structurePointId ? { structurePointId: v.structurePointId } : {}),
    ...(v.outgoing ? { outgoing: v.outgoing } : {}),
    ...(v.arcBulge !== undefined ? { arcBulge: v.arcBulge } : {}),
    ...(v.handleIn ? { handleIn: { x: v.handleIn.x + dx, y: v.handleIn.y + dy } } : {}),
    ...(v.handleOut ? { handleOut: { x: v.handleOut.x + dx, y: v.handleOut.y + dy } } : {}),
  }))
}

export function moveVertex(vertices: PathVertex[], index: number, x: number, y: number): PathVertex[] {
  return vertices.map((v, i) => {
    if (i !== index) return { ...v }
    const dx = x - v.x
    const dy = y - v.y
    return {
      x,
      y,
      ...(v.structurePointId ? { structurePointId: v.structurePointId } : {}),
      ...(v.outgoing ? { outgoing: v.outgoing } : {}),
      ...(v.arcBulge !== undefined ? { arcBulge: v.arcBulge } : {}),
      ...(v.handleIn ? { handleIn: { x: v.handleIn.x + dx, y: v.handleIn.y + dy } } : {}),
      ...(v.handleOut ? { handleOut: { x: v.handleOut.x + dx, y: v.handleOut.y + dy } } : {}),
    }
  })
}

export function updateHandle(
  vertices: PathVertex[],
  index: number,
  kind: 'in' | 'out',
  x: number,
  y: number,
): PathVertex[] {
  return vertices.map((v, i) => {
    if (i !== index) return { ...v }
    if (kind === 'in') return { ...v, handleIn: { x, y } }
    return { ...v, handleOut: { x, y } }
  })
}

function distancePointFromSegment(p: Point2D, a: Point2D, b: Point2D): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const lenSq = dx * dx + dy * dy
  if (lenSq < 1e-12) return Math.hypot(p.x - a.x, p.y - a.y)
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq
  t = Math.max(0, Math.min(1, t))
  const px = a.x + t * dx
  const py = a.y + t * dy
  return Math.hypot(p.x - px, p.y - py)
}

/** 设置单条边的 outgoing 类型（不写入贝塞尔控制柄） */
function setEdgeOutgoing(vertices: PathVertex[], edgeIndex: number, mode: CurveMode): PathVertex[] {
  const n = vertices.length
  const nextIndex = (edgeIndex + 1) % n

  if (mode === 'line') {
    return vertices.map((v, i) => {
      if (i === edgeIndex) return stripCurveFields(v)
      if (i === nextIndex) {
        const { handleIn: _, ...rest } = v
        return rest
      }
      return { ...v }
    })
  }

  return vertices.map((v, i) => {
    if (i !== edgeIndex) return { ...v }
    const { handleIn: _, handleOut: __, arcBulge: ___, ...base } = v
    return { ...base, outgoing: mode }
  })
}

function normalizePoint(v: Point2D): Point2D {
  const len = Math.hypot(v.x, v.y)
  if (len < 1e-12) return { x: 0, y: 0 }
  return { x: v.x / len, y: v.y / len }
}

/** 点选曲线：用局部三次贝塞尔连接相邻顶点，避免 Catmull-Rom 过冲自交 */
function applyPointPickCurveAtVertex(
  vertices: PathVertex[],
  vertexIndex: number,
): PathVertex[] {
  const n = vertices.length
  if (n < 3 || vertexIndex < 0 || vertexIndex >= n) return vertices.map(cloneVertex)

  const prevIdx = (vertexIndex - 1 + n) % n
  const nextIdx = (vertexIndex + 1) % n
  const a = vertices[prevIdx]!
  const p = vertices[vertexIndex]!
  const b = vertices[nextIdx]!

  if (distancePointFromSegment(p, a, b) <= 0.05) {
    let result = setEdgeOutgoing(vertices, prevIdx, 'line')
    result = setEdgeOutgoing(result, vertexIndex, 'line')
    return result
  }

  const d1 = { x: p.x - a.x, y: p.y - a.y }
  const d2 = { x: b.x - p.x, y: b.y - p.y }
  const len1 = Math.hypot(d1.x, d1.y)
  const len2 = Math.hypot(d2.x, d2.y)
  const tangent = normalizePoint({ x: d1.x + d2.x, y: d1.y + d2.y })
  const t1 = len1 / 3
  const t2 = len2 / 3

  const handleInP =
    tangent.x === 0 && tangent.y === 0
      ? { x: lerp(p.x, a.x, 1 / 3), y: lerp(p.y, a.y, 1 / 3) }
      : { x: p.x - tangent.x * t1, y: p.y - tangent.y * t1 }
  const handleOutP =
    tangent.x === 0 && tangent.y === 0
      ? { x: lerp(p.x, b.x, 1 / 3), y: lerp(p.y, b.y, 1 / 3) }
      : { x: p.x + tangent.x * t2, y: p.y + tangent.y * t2 }

  return vertices.map((v, i) => {
    if (i === prevIdx) {
      const { handleIn: _, arcBulge: __, ...base } = v
      return {
        ...base,
        outgoing: 'cubic',
        handleOut: { x: a.x + d1.x / 3, y: a.y + d1.y / 3 },
      }
    }
    if (i === vertexIndex) {
      const { arcBulge: _, ...base } = v
      return {
        ...base,
        outgoing: 'cubic',
        handleIn: handleInP,
        handleOut: handleOutP,
      }
    }
    if (i === nextIdx) {
      return {
        ...v,
        handleIn: { x: b.x - d2.x / 3, y: b.y - d2.y / 3 },
      }
    }
    return { ...v }
  })
}

/** 点选曲线：拖动顶点时，相邻边在偏离直线后自动变为局部曲线 */
export function movePointPickVertex(
  vertices: PathVertex[],
  index: number,
  x: number,
  y: number,
): PathVertex[] {
  const moved = moveVertex(vertices, index, x, y)
  return applyPointPickCurveAtVertex(moved, index)
}

export function updateArcBulge(vertices: PathVertex[], edgeIndex: number, bulge: number): PathVertex[] {
  return vertices.map((v, i) => (i === edgeIndex ? { ...v, arcBulge: bulge } : { ...v }))
}

export interface HandleGuide {
  vertexIndex: number
  edgeIndex?: number
  kind: 'in' | 'out' | 'quad' | 'arc'
  anchorX: number
  anchorY: number
  handleX: number
  handleY: number
}

export function getHandleGuides(vertices: PathVertex[], closed = true): HandleGuide[] {
  const guides: HandleGuide[] = []
  const n = vertices.length
  if (n === 0) return guides

  vertices.forEach((v, i) => {
    const prev = closed ? vertices[(i - 1 + n) % n]! : i > 0 ? vertices[i - 1]! : null
    const to = closed
      ? vertices[(i + 1) % n]!
      : i < n - 1
        ? vertices[i + 1]!
        : null
    const outgoingMode = getEdgeMode(v)
    const incomingMode = prev ? getEdgeMode(prev) : 'line'

    if (outgoingMode === 'cubic' && v.handleOut) {
      guides.push({
        vertexIndex: i,
        kind: 'out',
        anchorX: v.x,
        anchorY: v.y,
        handleX: v.handleOut.x,
        handleY: v.handleOut.y,
      })
    }

    if (incomingMode === 'cubic' && v.handleIn) {
      guides.push({
        vertexIndex: i,
        kind: 'in',
        anchorX: v.x,
        anchorY: v.y,
        handleX: v.handleIn.x,
        handleY: v.handleIn.y,
      })
    }

    if (outgoingMode === 'quadratic' && v.handleOut) {
      guides.push({
        vertexIndex: i,
        kind: 'quad',
        anchorX: v.x,
        anchorY: v.y,
        handleX: v.handleOut.x,
        handleY: v.handleOut.y,
      })
    }

    if (outgoingMode === 'arc' && to) {
      const mid = arcMidpoint(v, to, v.arcBulge ?? 0.25)
      guides.push({
        vertexIndex: i,
        edgeIndex: i,
        kind: 'arc',
        anchorX: (v.x + to.x) / 2,
        anchorY: (v.y + to.y) / 2,
        handleX: mid.x,
        handleY: mid.y,
      })
    }
  })

  return guides
}

export function nearestPathEdge(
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

  const edgeCount = vertices.length
  for (let i = 0; i < edgeCount; i++) {
    const edgeFlat: Point2D[] = [{ x: vertices[i]!.x, y: vertices[i]!.y }]
    sampleEdge(vertices, i, true, 16, (p) => edgeFlat.push(p))
    for (let j = 1; j < edgeFlat.length; j++) {
      const a = edgeFlat[j - 1]!
      const b = edgeFlat[j]!
      sampleSegment(a.x, a.y, b.x, b.y, i)
    }
  }

  return { edgeIndex: bestIndex, point: bestPoint, distSq: bestDistSq }
}

/** 是否可在边上插入新顶点（排除贴近已有顶点的情况） */
export function findEdgeInsertPoint(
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

  if (vertices.length < 3) return null

  for (const v of vertices) {
    if (Math.hypot(x - v.x, y - v.y) < vertexAvoid) return null
  }

  const hit = nearestPathEdge(x, y, vertices)
  if (hit.distSq > edgeTolerance * edgeTolerance) return null

  const n = vertices.length
  const from = vertices[hit.edgeIndex]!
  const to = vertices[(hit.edgeIndex + 1) % n]!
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

/**
 * 在边上插入顶点，将一条边拆成两条。
 * 若原边为曲线，插入后两段均变为直线（便于拖拽出角点）。
 */
export function insertVertexOnPathEdge(
  vertices: PathVertex[],
  edgeIndex: number,
  point: Point2D,
): PathVertex[] {
  const n = vertices.length
  if (edgeIndex < 0 || edgeIndex >= n) return vertices.map(cloneVertex)

  const result = vertices.map(cloneVertex)
  result.splice(edgeIndex + 1, 0, { x: point.x, y: point.y, outgoing: 'line' })

  if (getEdgeMode(vertices[edgeIndex]!) !== 'line') {
    result[edgeIndex] = stripCurveFields(result[edgeIndex]!)
  }

  const toVertexIndex = edgeIndex + 2
  if (toVertexIndex < result.length) {
    const to = result[toVertexIndex]!
    if (to.handleIn) {
      const { handleIn: _, ...rest } = to
      result[toVertexIndex] = rest
    }
  }

  return result
}

/** 采样单边为折线（含起点） */
export function sampleEdgePolyline(
  vertices: PathVertex[],
  edgeIndex: number,
  closed = true,
  steps = 24,
): Point2D[] {
  const from = vertices[edgeIndex]!
  const points: Point2D[] = [{ x: from.x, y: from.y }]
  sampleEdge(vertices, edgeIndex, closed, steps, (p) => points.push(p))
  return points
}

/** 圆弧几何参数（半径、圆心角、弧长） */
export function getArcGeometry(from: Point2D, to: Point2D, bulge: number) {
  const params = arcSvgParams(from, to, bulge)
  if (!params) return null
  const arcAngleRad = Math.abs(4 * Math.atan(bulge))
  return {
    radius: params.radius,
    largeArc: params.largeArc,
    sweep: params.sweep,
    arcAngleRad,
    arcAngleDeg: (arcAngleRad * 180) / Math.PI,
    arcLength: params.radius * arcAngleRad,
  }
}

export function getEdgeModeAt(vertices: PathVertex[], edgeIndex: number): CurveMode {
  return getEdgeMode(vertices[edgeIndex]!)
}
