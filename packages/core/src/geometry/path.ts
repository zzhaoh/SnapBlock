import type { CurveMode, PathVertex, PatternPiece, Point2D } from '../types.js'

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
  if (chord < 1e-9) return mid
  const sagitta = (bulge * chord) / 2
  const nx = -dy / chord
  const ny = dx / chord
  return { x: mid.x - nx * sagitta, y: mid.y - ny * sagitta }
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
  return (-2 * sagitta) / chord
}

export function pathEdgePointAt(
  vertices: PathVertex[],
  edgeIndex: number,
  t: number,
  closed = true,
): Point2D {
  const from = vertices[edgeIndex]!
  const to = vertices[(edgeIndex + 1) % vertices.length]!
  if (t <= 0) return { x: from.x, y: from.y }
  if (t >= 1) return { x: to.x, y: to.y }
  switch (getEdgeMode(from)) {
    case 'quadratic':
      return quadAt(t, from, from.handleOut ?? interpolatePoint(from, to, 0.5), to)
    case 'cubic':
      return cubicAt(t, from, from.handleOut ?? from, to.handleIn ?? to, to)
    case 'spline':
      return catmullRomAt(t, vertexAt(vertices, edgeIndex - 1, closed), from, to,
        vertexAt(vertices, edgeIndex + 2, closed))
    case 'arc': {
      const bulge = from.arcBulge ?? 0.25
      if (!arcSvgParams(from, to, bulge)) break
      const dx = to.x - from.x
      const dy = to.y - from.y
      const offset = (1 - bulge * bulge) / (4 * bulge)
      const cx = (from.x + to.x) / 2 - dy * offset
      const cy = (from.y + to.y) / 2 + dx * offset
      const angle = 4 * Math.atan(bulge) * t
      const cos = Math.cos(angle)
      const sin = Math.sin(angle)
      return {
        x: cx + (from.x - cx) * cos - (from.y - cy) * sin,
        y: cy + (from.x - cx) * sin + (from.y - cy) * cos,
      }
    }
  }
  return interpolatePoint(from, to, t)
}

function interpolatePoint(a: Point2D, b: Point2D, t: number): Point2D {
  return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) }
}

function splineControls(vertices: PathVertex[], edgeIndex: number, closed: boolean): [Point2D, Point2D] {
  const from = vertices[edgeIndex]!
  const to = vertices[(edgeIndex + 1) % vertices.length]!
  const previous = vertexAt(vertices, edgeIndex - 1, closed)
  const next = vertexAt(vertices, edgeIndex + 2, closed)
  return [
    { x: from.x + (to.x - previous.x) / 6, y: from.y + (to.y - previous.y) / 6 },
    { x: to.x - (next.x - from.x) / 6, y: to.y - (next.y - from.y) / 6 },
  ]
}

// 样条依赖邻点，改变拓扑前固化为等价贝塞尔，避免未编辑的边跟着变形。
export function materializePathSplines(vertices: PathVertex[], closed = true): PathVertex[] {
  const result = vertices.map(cloneVertex)
  const edgeCount = closed ? vertices.length : vertices.length - 1
  for (let i = 0; i < edgeCount; i++) {
    if (getEdgeMode(vertices[i]!) !== 'spline') continue
    const [cp1, cp2] = splineControls(vertices, i, closed)
    result[i]!.outgoing = 'cubic'
    result[i]!.handleOut = cp1
    result[(i + 1) % result.length]!.handleIn = cp2
  }
  return result
}

export function samplePathEdgesAdaptive(
  vertices: PathVertex[],
  options: {
    toleranceCm?: number
    maxOffsetCm?: number
    onSegmentBounds?: (bounds: Point2D[]) => void
  } = {},
): Point2D[][] {
  const tolerance = options.toleranceCm ?? 0.005
  const offset = options.maxOffsetCm ?? 0
  if (!Number.isFinite(tolerance) || tolerance <= 0 || !Number.isFinite(offset) || offset < 0) {
    throw new Error('曲线采样精度或缝份宽度无效。')
  }
  for (const vertex of vertices) {
    for (const p of [vertex, vertex.handleIn, vertex.handleOut]) {
      if (p && (!Number.isFinite(p.x) || !Number.isFinite(p.y))) throw new Error('曲线包含无效坐标。')
    }
    if (vertex.arcBulge !== undefined && !Number.isFinite(vertex.arcBulge)) throw new Error('圆弧参数无效。')
  }
  let pointCount = 0
  const cosineLimit = offset > 0 ? offset / (offset + tolerance / 2) : 0
  function append(points: Point2D[], p: Point2D) {
    if (++pointCount > 4096 || !Number.isFinite(p.x) || !Number.isFinite(p.y)) {
      throw new Error('曲线过于复杂，无法在指定精度内生成缝份。')
    }
    points.push({ x: p.x, y: p.y })
  }
  function subdivide(points: Point2D[], controls: Point2D[], depth: number) {
    const a = controls[0]!
    const b = controls[controls.length - 1]!
    const chord = { x: b.x - a.x, y: b.y - a.y }
    const length = Math.hypot(chord.x, chord.y)
    const flat = controls.slice(1, -1).every((p) => distancePointFromSegment(p, a, b) <= tolerance / 2)
    const aligned = controls.slice(1).every((p, i) => {
      const dx = p.x - controls[i]!.x
      const dy = p.y - controls[i]!.y
      const len = Math.hypot(dx, dy)
      return len === 0 || (length > 0 && (dx * chord.x + dy * chord.y) / (len * length) >= cosineLimit)
    })
    if (flat && aligned) {
      append(points, b)
      options.onSegmentBounds?.(controls.map((p) => ({ x: p.x, y: p.y })))
      return
    }
    if (depth >= 20) throw new Error('曲线存在退化折返或精度不足，无法生成缝份。')
    const left = [a]
    const right = [b]
    let row = controls
    while (row.length > 1) {
      row = row.slice(1).map((p, i) => interpolatePoint(row[i]!, p, 0.5))
      left.push(row[0]!)
      right.unshift(row[row.length - 1]!)
    }
    subdivide(points, left, depth + 1)
    subdivide(points, right, depth + 1)
  }
  return vertices.map((from, i) => {
    const to = vertices[(i + 1) % vertices.length]!
    const points: Point2D[] = []
    append(points, from)
    switch (getEdgeMode(from)) {
      case 'quadratic':
        subdivide(points, [from, from.handleOut ?? interpolatePoint(from, to, 0.5), to], 0)
        break
      case 'cubic':
        subdivide(points, [from, from.handleOut ?? from, to.handleIn ?? to, to], 0)
        break
      case 'spline':
        subdivide(points, [from, ...splineControls(vertices, i, true), to], 0)
        break
      case 'arc': {
        const bulge = from.arcBulge ?? 0.25
        const arc = arcSvgParams(from, to, bulge)
        if (!arc) {
          append(points, to)
          options.onSegmentBounds?.([{ x: from.x, y: from.y }, { x: to.x, y: to.y }])
          break
        }
        const angleStep = Math.min(Math.PI / 2, 2 * Math.acos(Math.max(-1, 1 - tolerance / (2 * (arc.radius + offset)))))
        const sweep = 4 * Math.atan(bulge)
        const steps = Math.max(1, Math.ceil(Math.abs(sweep) / angleStep))
        if (!Number.isFinite(steps) || steps + pointCount > 4096) throw new Error('圆弧过于复杂，无法在指定精度内生成缝份。')
        const centerOffset = (1 - bulge * bulge) / (4 * bulge)
        const cx = (from.x + to.x) / 2 - (to.y - from.y) * centerOffset
        const cy = (from.y + to.y) / 2 + (to.x - from.x) * centerOffset
        for (let step = 1; step <= steps; step++) {
          const previous = points.at(-1)!
          const end = pathEdgePointAt(vertices, i, step / steps)
          append(points, end)
          if (options.onSegmentBounds) {
            const mid = pathEdgePointAt(vertices, i, (step - 0.5) / steps)
            const cosine = Math.cos(sweep / steps / 2)
            options.onSegmentBounds([previous, { x: cx + (mid.x - cx) / cosine, y: cy + (mid.y - cy) / cosine }, end])
          }
        }
        break
      }
      default:
        append(points, to)
        options.onSegmentBounds?.([{ x: from.x, y: from.y }, { x: to.x, y: to.y }])
    }
    return points
  })
}

function sampleEdge(
  vertices: PathVertex[],
  edgeIndex: number,
  closed: boolean,
  steps: number,
  emit: (p: Point2D) => void,
) {
  const count = getEdgeMode(vertices[edgeIndex]!) === 'line' ? 1 : steps
  for (let s = 1; s <= count; s++) emit(pathEdgePointAt(vertices, edgeIndex, s / count, closed))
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
    const [cp1, cp2] = splineControls(vertices, edgeIndex, closed)
    return `${d} C ${cp1.x} ${cp1.y} ${cp2.x} ${cp2.y} ${to.x} ${to.y}`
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

function bernsteinRoots(coefficients: number[]): number[] {
  if (coefficients.length < 2 || coefficients.every(v => v === 0) ||
    coefficients.every(v => v > 0) || coefficients.every(v => v < 0)) return []
  const evaluate = (t: number) => {
    const values = [...coefficients]
    for (let count = values.length - 1; count > 0; count--) {
      for (let i = 0; i < count; i++) values[i] = lerp(values[i]!, values[i + 1]!, t)
    }
    return values[0]!
  }
  const critical = bernsteinRoots(coefficients.slice(1).map((v, i) => v - coefficients[i]!))
  const stops = [0, ...critical.filter(t => t > 0 && t < 1), 1]
  const tolerance = 32 * Number.EPSILON * Math.max(...coefficients.map(Math.abs))
  const roots: number[] = []
  for (let i = 0; i < stops.length; i++) {
    let low = stops[i]!
    let lowValue = evaluate(low)
    if (Math.abs(lowValue) <= tolerance) roots.push(low)
    if (i === stops.length - 1) break
    let high = stops[i + 1]!
    const highValue = evaluate(high)
    if (Math.abs(lowValue) <= tolerance || Math.abs(highValue) <= tolerance ||
      (lowValue > 0) === (highValue > 0)) continue
    for (let step = 0; step < 64; step++) {
      const middle = (low + high) / 2
      if (middle === low || middle === high) break
      const value = evaluate(middle)
      if (value === 0) {
        low = high = middle
        break
      }
      if ((value > 0) === (lowValue > 0)) {
        low = middle
        lowValue = value
      } else high = middle
    }
    roots.push((low + high) / 2)
  }
  return roots
}

export function nearestPointOnPathEdge(
  vertices: PathVertex[],
  edgeIndex: number,
  point: Point2D,
  closed = true,
): { t: number; point: Point2D; distSq: number } {
  const at = (t: number) => pathEdgePointAt(vertices, edgeIndex, t, closed)
  const distance = (p: Point2D) => (p.x - point.x) ** 2 + (p.y - point.y) ** 2
  const from = vertices[edgeIndex]!
  const to = vertices[(edgeIndex + 1) % vertices.length]!
  const mode = getEdgeMode(from)
  const bulge = from.arcBulge ?? 0.25
  if (mode === 'line' || (mode === 'arc' && !arcSvgParams(from, to, bulge))) {
    const dx = to.x - from.x
    const dy = to.y - from.y
    const lengthSq = dx * dx + dy * dy
    const t = lengthSq === 0 ? 0 : Math.max(0, Math.min(1,
      ((point.x - from.x) * dx + (point.y - from.y) * dy) / lengthSq))
    const projected = at(t)
    return { t, point: projected, distSq: distance(projected) }
  }

  let best = { t: 0, point: at(0), distSq: distance(from) }
  const consider = (t: number) => {
    const p = at(t)
    const distSq = distance(p)
    if (distSq < best.distSq) best = { t, point: p, distSq }
  }
  consider(1)
  if (mode === 'arc') {
    const offset = (1 - bulge * bulge) / (4 * bulge)
    const cx = (from.x + to.x) / 2 - (to.y - from.y) * offset
    const cy = (from.y + to.y) / 2 + (to.x - from.x) * offset
    const sweep = 4 * Math.atan(bulge)
    const angle = Math.sign(sweep) * (Math.atan2(point.y - cy, point.x - cx) - Math.atan2(from.y - cy, from.x - cx))
    const turn = 2 * Math.PI
    const t = ((angle % turn + turn) % turn) / Math.abs(sweep)
    if (t <= 1) consider(t)
    return best
  }

  const controls = mode === 'quadratic'
    ? [from, from.handleOut ?? interpolatePoint(from, to, 0.5), to]
    : [from, ...(mode === 'spline' ? splineControls(vertices, edgeIndex, closed) : [from.handleOut ?? from, to.handleIn ?? to]), to]
  const degree = controls.length - 1
  const weights = degree === 2 ? [1, 2, 1] : [1, 3, 3, 1]
  const derivativeWeights = degree === 2 ? [1, 1] : [1, 2, 1]
  const productWeights = degree === 2 ? [1, 3, 3, 1] : [1, 5, 10, 10, 5, 1]
  const coefficients = Array<number>(2 * degree).fill(0)
  // All roots of (B(t) - point) · B'(t) are needed; one sampled minimum can select the wrong branch.
  for (let i = 0; i <= degree; i++) {
    for (let j = 0; j < degree; j++) {
      const weight = weights[i]! * derivativeWeights[j]! / productWeights[i + j]!
      const dx = controls[j + 1]!.x - controls[j]!.x
      const dy = controls[j + 1]!.y - controls[j]!.y
      coefficients[i + j]! += weight * ((controls[i]!.x - point.x) * dx + (controls[i]!.y - point.y) * dy)
    }
  }
  bernsteinRoots(coefficients).forEach(consider)
  return best
}

export function nearestPathEdge(
  x: number,
  y: number,
  vertices: PathVertex[],
  closed = true,
): { edgeIndex: number; point: Point2D; distSq: number } {
  let best = { edgeIndex: 0, point: vertices[0] ?? { x, y }, distSq: Infinity }
  const edgeCount = closed ? vertices.length : vertices.length - 1
  for (let i = 0; i < edgeCount; i++) {
    const hit = nearestPointOnPathEdge(vertices, i, { x, y }, closed)
    if (hit.distSq < best.distSq) best = { edgeIndex: i, point: hit.point, distSq: hit.distSq }
  }
  return best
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

export function splitPathEdgeAt(
  vertices: PathVertex[],
  edgeIndex: number,
  t: number,
  closed = true,
): PathVertex[] {
  const edgeCount = closed ? vertices.length : vertices.length - 1
  if (vertices.length < 2 || edgeIndex < 0 || edgeIndex >= edgeCount || t <= 0 || t >= 1) {
    return vertices.map(cloneVertex)
  }
  const result = materializePathSplines(vertices, closed)
  const from = result[edgeIndex]!
  const to = result[(edgeIndex + 1) % result.length]!
  const mode = getEdgeMode(from)
  const inserted: PathVertex = { ...pathEdgePointAt(result, edgeIndex, t, closed), outgoing: mode }

  if (mode === 'quadratic') {
    const control = from.handleOut ?? interpolatePoint(from, to, 0.5)
    from.handleOut = interpolatePoint(from, control, t)
    inserted.handleOut = interpolatePoint(control, to, t)
  } else if (mode === 'cubic') {
    const cp1 = from.handleOut ?? from
    const cp2 = to.handleIn ?? to
    const a = interpolatePoint(from, cp1, t)
    const b = interpolatePoint(cp1, cp2, t)
    const c = interpolatePoint(cp2, to, t)
    from.handleOut = a
    inserted.handleIn = interpolatePoint(a, b, t)
    inserted.handleOut = interpolatePoint(b, c, t)
    to.handleIn = c
  } else if (mode === 'arc') {
    const angleQuarter = Math.atan(from.arcBulge ?? 0.25)
    from.arcBulge = Math.tan(angleQuarter * t)
    inserted.arcBulge = Math.tan(angleQuarter * (1 - t))
  }
  result.splice(edgeIndex + 1, 0, inserted)
  return result
}

export function insertVertexOnPathEdge(
  vertices: PathVertex[],
  edgeIndex: number,
  point: Point2D,
  closed = true,
): PathVertex[] {
  const edgeCount = closed ? vertices.length : vertices.length - 1
  if (vertices.length < 2 || edgeIndex < 0 || edgeIndex >= edgeCount) return vertices.map(cloneVertex)
  const hit = nearestPointOnPathEdge(vertices, edgeIndex, point, closed)
  return splitPathEdgeAt(vertices, edgeIndex, hit.t, closed)
}

export function insertPatternPieceVertexOnEdge(
  piece: PatternPiece,
  edgeIndex: number,
  point: Point2D,
): PatternPiece {
  const vertices = insertVertexOnPathEdge(piece.vertices, edgeIndex, point)
  if (vertices.length === piece.vertices.length) return piece
  return {
    ...piece,
    vertices,
    ...(piece.edgeSeamAllowances ? {
      edgeSeamAllowances: piece.edgeSeamAllowances.flatMap((entry) => {
        if (entry.edgeIndex < edgeIndex) return [{ ...entry }]
        if (entry.edgeIndex > edgeIndex) return [{ ...entry, edgeIndex: entry.edgeIndex + 1 }]
        return [{ ...entry }, { ...entry, edgeIndex: edgeIndex + 1 }]
      }),
    } : {}),
  }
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
