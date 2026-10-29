import type { PathVertex, PatternPiece, Point2D } from '../types.js'
import { cloneVertex, materializePathSplines, pathEdgePointAt, splitPathEdgeAt } from './path.js'

const EPS = 1e-6
// Distances are in cm; parameters are refined to floating-point precision, not a sampling grid.
const GEOMETRY_EPS = 1e-9
const ROUND_OFF = 64 * Number.EPSILON

function dist(a: Point2D, b: Point2D): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

/** 两线段交点；平行或共线时返回 null。 */
export function segmentIntersection(
  a1: Point2D,
  a2: Point2D,
  b1: Point2D,
  b2: Point2D,
): Point2D | null {
  const dx1 = a2.x - a1.x
  const dy1 = a2.y - a1.y
  const dx2 = b2.x - b1.x
  const dy2 = b2.y - b1.y
  const denom = dx1 * dy2 - dy1 * dx2
  if (Math.abs(denom) < EPS) return null

  const t = ((b1.x - a1.x) * dy2 - (b1.y - a1.y) * dx2) / denom
  const u = ((b1.x - a1.x) * dy1 - (b1.y - a1.y) * dx1) / denom

  if (t < -EPS || t > 1 + EPS || u < -EPS || u > 1 + EPS) return null

  return {
    x: a1.x + t * dx1,
    y: a1.y + t * dy1,
  }
}

interface LineFrame {
  origin: Point2D
  direction: Point2D
}

function side(p: Point2D, frame: LineFrame): number {
  return frame.direction.x * (p.y - frame.origin.y) - frame.direction.y * (p.x - frame.origin.x)
}

function along(p: Point2D, frame: LineFrame): number {
  return frame.direction.x * (p.x - frame.origin.x) + frame.direction.y * (p.y - frame.origin.y)
}

function evaluate(coefficients: number[], t: number): number {
  return coefficients.reduceRight((value, coefficient) => value * t + coefficient, 0)
}

function derivative(coefficients: number[]): number[] {
  return coefficients.slice(1).map((coefficient, i) => coefficient * (i + 1))
}

/** Monotone intervals isolate every root, including double roots at extrema. */
function bracketRoots(value: (t: number) => number, stops: number[], tolerance: number): number[] {
  const roots: number[] = []
  for (let i = 0; i < stops.length; i++) {
    const start = stops[i]!
    const startValue = value(start)
    if (Math.abs(startValue) <= tolerance) roots.push(start)
    if (i === stops.length - 1) break
    let low = start
    let high = stops[i + 1]!
    let lowValue = startValue
    const highValue = value(high)
    if (Math.abs(startValue) <= tolerance || Math.abs(highValue) <= tolerance) continue
    if ((lowValue > 0) === (highValue > 0)) continue
    for (let step = 0; step < 64; step++) {
      const middle = (low + high) / 2
      if (middle === low || middle === high) break
      const middleValue = value(middle)
      if (middleValue === 0) {
        low = high = middle
        break
      }
      if ((middleValue > 0) === (lowValue > 0)) {
        low = middle
        lowValue = middleValue
      } else {
        high = middle
      }
    }
    roots.push((low + high) / 2)
  }
  return roots.sort((a, b) => a - b)
}

function polynomialRoots(coefficients: number[]): number[] {
  const c = [...coefficients]
  const tolerance = ROUND_OFF * Math.max(1, ...c.map(Math.abs))
  while (c.length > 1 && Math.abs(c[c.length - 1]!) <= tolerance) c.pop()
  if (c.length <= 1) return []
  const critical = polynomialRoots(derivative(c)).filter((t) => t > 0 && t < 1)
  return bracketRoots((t) => evaluate(c, t), [0, ...critical, 1], tolerance)
}

function bezierCoefficients(values: number[]): number[] {
  const [a, b, c, d] = values as [number, number, number, number]
  if (values.length === 2) return [a, b - a]
  if (values.length === 3) return [a, 2 * (b - a), a - 2 * b + c]
  return [a, 3 * (b - a), 3 * (a - 2 * b + c), -a + 3 * b - 3 * c + d]
}

function edgeControls(vertices: PathVertex[], edge: number): Point2D[] {
  const from = vertices[edge]!
  const to = vertices[(edge + 1) % vertices.length]!
  if (from.outgoing === 'quadratic') {
    return [from, from.handleOut ?? { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }, to]
  }
  if (from.outgoing === 'cubic') return [from, from.handleOut ?? from, to.handleIn ?? to, to]
  return [from, to]
}

interface EdgeRoots {
  roots: number[]
  coincident?: [number, number]
  tangent: (t: number) => boolean
}

function edgeRoots(vertices: PathVertex[], edge: number, frame: LineFrame): EdgeRoots {
  const from = vertices[edge]!
  const to = vertices[(edge + 1) % vertices.length]!
  const bulge = from.arcBulge ?? 0.25
  if (from.outgoing === 'arc' && Math.abs(bulge) >= 1e-9 && dist(from, to) >= 1e-9) {
    // SVG sweep=1 for positive bulge. The centre is on the chord's LEFT normal.
    const factor = (1 - bulge * bulge) / (4 * bulge)
    const center = {
      x: (from.x + to.x) / 2 - (to.y - from.y) * factor,
      y: (from.y + to.y) / 2 + (to.x - from.x) * factor,
    }
    const start = Math.atan2(from.y - center.y, from.x - center.x)
    const sweep = 4 * Math.atan(bulge)
    const normalAngle = Math.atan2(frame.direction.x, -frame.direction.y)
    const critical: number[] = []
    for (let turn = -3; turn <= 3; turn++) {
      const t = (normalAngle + turn * Math.PI - start) / sweep
      if (t > 0 && t < 1) critical.push(t)
    }
    critical.sort((a, b) => a - b)
    const value = (t: number) => side(pathEdgePointAt(vertices, edge, t), frame)
    const tolerance = ROUND_OFF * Math.max(1, dist(center, from), Math.abs(side(center, frame)))
    return {
      roots: bracketRoots(value, [0, ...critical, 1], tolerance),
      tangent: (t) => critical.some((c) => Math.abs(c - t) <= ROUND_OFF),
    }
  }

  const controls = edgeControls(vertices, edge)
  const values = controls.map((p) => side(p, frame))
  const coefficients = bezierCoefficients(values)
  const tolerance = ROUND_OFF * Math.max(1, ...coefficients.map(Math.abs))
  if (values.every((value) => Math.abs(value) <= GEOMETRY_EPS)) {
    const projection = bezierCoefficients(controls.map((p) => along(p, frame)))
    const extrema = [0, 1, ...polynomialRoots(derivative(projection))].map((t) => evaluate(projection, t))
    return { roots: [0, 1], coincident: [Math.min(...extrema), Math.max(...extrema)], tangent: () => true }
  }
  return {
    roots: polynomialRoots(coefficients),
    tangent: (t) => Math.abs(evaluate(derivative(coefficients), t)) <= tolerance,
  }
}

interface EdgeHit {
  point: Point2D
  edgeIndex: number
  t: number
  position: number
  tangent: boolean
  crossing: boolean
}

function lineIntersections(vertices: PathVertex[], frame: LineFrame) {
  const n = vertices.length
  const hits: EdgeHit[] = []
  const overlaps: [number, number][] = []
  for (let i = 0; i < n; i++) {
    const result = edgeRoots(vertices, i, frame)
    if (result.coincident) overlaps.push(result.coincident)
    for (const t of result.roots) {
      // Only shared path endpoints are deduplicated; distinct roots on one edge stay distinct.
      const edgeIndex = t === 1 ? (i + 1) % n : i
      const parameter = t === 1 ? 0 : t
      hits.push({
        point: pathEdgePointAt(vertices, edgeIndex, parameter),
        edgeIndex,
        t: parameter,
        position: edgeIndex + parameter,
        tangent: parameter > 0 && result.tangent(t),
        crossing: false,
      })
    }
  }
  hits.sort((a, b) => a.position - b.position)
  const unique = hits.filter((hit, i) => i === 0 || hit.position !== hits[i - 1]!.position)

  // Examine root-free parameter intervals, not a fixed delta which could skip close roots.
  const intervalSide = (start: number, end: number): number => {
    let current = start
    while (current < end) {
      const edge = Math.floor(current)
      const stop = Math.min(edge + 1, end)
      const value = side(pathEdgePointAt(vertices, edge % n, (current + stop) / 2 - edge), frame)
      if (Math.abs(value) > GEOMETRY_EPS) return Math.sign(value)
      current = stop
    }
    return 0
  }
  for (let i = 0; i < unique.length; i++) {
    const hit = unique[i]!
    const prev = unique[(i - 1 + unique.length) % unique.length]!
    const next = unique[(i + 1) % unique.length]!
    const before = intervalSide(prev.position, hit.position + (i === 0 ? n : 0))
    const after = intervalSide(hit.position, next.position + (i === unique.length - 1 ? n : 0))
    // Stationary inflections affect containment parity even though cuts reject them.
    hit.crossing = before * after < 0
  }
  return { hits: unique, overlaps }
}

/** Even/odd containment against the actual curves, including their boundary. */
function containsPoint(vertices: PathVertex[], point: Point2D): boolean {
  // With n edges, n + 1 ray directions guarantee one without collinear boundary edges.
  for (let attempt = 0; attempt <= vertices.length; attempt++) {
    const slope = attempt / (vertices.length + 1)
    const length = Math.hypot(1, slope)
    const frame = { origin: point, direction: { x: 1 / length, y: slope / length } }
    const { hits, overlaps } = lineIntersections(vertices, frame)
    if (hits.some((hit) => dist(hit.point, point) <= GEOMETRY_EPS)) return true
    if (overlaps.some(([low, high]) => low <= GEOMETRY_EPS && high >= -GEOMETRY_EPS)) return true
    if (overlaps.length > 0) continue
    return hits.filter((hit) => hit.crossing && along(hit.point, frame) > 0).length % 2 === 1
  }
  return false
}

function finitePoint(point: Point2D): boolean {
  return Number.isFinite(point.x) && Number.isFinite(point.y)
}

/** 保形分割简单闭合裁片；相切、重合、多穿越或退化返回 null，结果沿用原 id/name。 */
export function splitPatternPieceBySegment(
  piece: PatternPiece,
  cutA: Point2D,
  cutB: Point2D,
): [PatternPiece, PatternPiece] | null {
  if (piece.vertices.length < 2 || !finitePoint(cutA) || !finitePoint(cutB)) return null
  if (piece.vertices.some((v) => !finitePoint(v) ||
    (v.handleIn && !finitePoint(v.handleIn)) || (v.handleOut && !finitePoint(v.handleOut)) ||
    (v.arcBulge !== undefined && !Number.isFinite(v.arcBulge)))) return null
  const length = dist(cutA, cutB)
  if (length <= GEOMETRY_EPS || !Number.isFinite(length)) return null
  const frame = {
    origin: cutA,
    direction: { x: (cutB.x - cutA.x) / length, y: (cutB.y - cutA.y) / length },
  }
  let vertices = materializePathSplines(piece.vertices)
  const intersections = lineIntersections(vertices, frame)
  if (intersections.overlaps.some(([low, high]) => high >= -GEOMETRY_EPS && low <= length + GEOMETRY_EPS)) return null
  const hits = intersections.hits.filter((hit) => {
    const projection = along(hit.point, frame)
    return projection >= -GEOMETRY_EPS && projection <= length + GEOMETRY_EPS
  })
  if (hits.length !== 2 || hits.some((hit) => !hit.crossing || hit.tangent)) return null
  const [first, second] = hits as [EdgeHit, EdgeHit]
  if (dist(first.point, second.point) <= GEOMETRY_EPS) return null
  const middle = { x: (first.point.x + second.point.x) / 2, y: (first.point.y + second.point.y) / 2 }
  if (!containsPoint(vertices, middle)) return null

  // Descending insertion preserves edge indices; repeated hits use the remaining sub-interval.
  const sources = vertices.map((_, i) => i)
  const inserted: number[] = []
  const upperParameters = new Map<number, number>()
  for (const hit of [...hits].reverse()) {
    if (hit.t === 0) {
      inserted.push(hit.edgeIndex)
      continue
    }
    const parameter = hit.t / (upperParameters.get(hit.edgeIndex) ?? 1)
    const next = splitPathEdgeAt(vertices, hit.edgeIndex, parameter)
    if (next.length !== vertices.length + 1) return null
    vertices = next
    const index = hit.edgeIndex + 1
    for (let i = 0; i < inserted.length; i++) if (inserted[i]! >= index) inserted[i]!++
    inserted.push(index)
    sources.splice(index, 0, sources[hit.edgeIndex]!)
    upperParameters.set(hit.edgeIndex, hit.t)
  }
  const makePiece = (start: number, end: number): PatternPiece => {
    let chain: PathVertex[] = []
    const chainSources: (number | null)[] = []
    for (let i = start; ; i = (i + 1) % vertices.length) {
      chain.push(cloneVertex(vertices[i]!))
      chainSources.push(i === end ? null : sources[i]!)
      if (i === end) break
    }
    const last = chain[chain.length - 1]!
    last.outgoing = 'line'
    delete last.handleOut
    delete last.arcBulge
    delete chain[0]!.handleIn
    // A curve plus its cut chord needs exact subdivision to provide at least three anchors.
    if (chain.length === 2) {
      chain = splitPathEdgeAt(chain, 0, 0.5)
      chainSources.splice(1, 0, chainSources[0]!)
    }
    const result: PatternPiece = { ...piece, vertices: chain }
    if (piece.edgeSeamAllowances) {
      result.edgeSeamAllowances = chainSources.flatMap((source, edgeIndex) => {
        const override = source === null ? undefined : piece.edgeSeamAllowances!.find((s) => s.edgeIndex === source)
        return override ? [{ edgeIndex, valueCm: override.valueCm }] : []
      })
    }
    if (piece.structurePoints) {
      const bound = new Set(chain.map((v) => v.structurePointId).filter(Boolean))
      result.structurePoints = piece.structurePoints
        .filter((p) => bound.has(p.id) || containsPoint(chain, p))
        .map((p) => ({ ...p }))
    }
    return result
  }
  return [makePiece(inserted[1]!, inserted[0]!), makePiece(inserted[0]!, inserted[1]!)]
}

/** 兼容纯直线多边形 API；不再静默只取多交点中的前两个。 */
export function splitPolygonBySegment(
  points: Point2D[],
  cutA: Point2D,
  cutB: Point2D,
): [Point2D[], Point2D[]] | null {
  if (points.length < 3) return null
  const result = splitPatternPieceBySegment({ id: '', name: '', vertices: points.map((p) => ({ x: p.x, y: p.y })) }, cutA, cutB)
  return result ? result.map((piece) => piece.vertices.map(({ x, y }) => ({ x, y }))) as [Point2D[], Point2D[]] : null
}
