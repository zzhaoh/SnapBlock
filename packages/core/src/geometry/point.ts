import type { PathVertex, Point2D } from '../types.js'

export function point(x: number, y: number): Point2D {
  return { x, y }
}

export function vertex(x: number, y: number): PathVertex {
  return { x, y }
}

export function verticesFromPoints(points: Point2D[]): PathVertex[] {
  return points.map((p) => ({ x: p.x, y: p.y }))
}

/** 多边形包围盒 */
export function boundingBox(points: Point2D[]) {
  const xs = points.map((p) => p.x)
  const ys = points.map((p) => p.y)
  return {
    minX: Math.min(...xs),
    minY: Math.min(...ys),
    maxX: Math.max(...xs),
    maxY: Math.max(...ys),
    width: Math.max(...xs) - Math.min(...xs),
    height: Math.max(...ys) - Math.min(...ys),
  }
}

/** 多边形中心 */
export function centroid(points: Point2D[]): Point2D {
  const n = points.length
  const sum = points.reduce(
    (acc, p) => ({ x: acc.x + p.x, y: acc.y + p.y }),
    { x: 0, y: 0 },
  )
  return { x: sum.x / n, y: sum.y / n }
}

/** 平移多边形 */
export function translate(points: Point2D[], dx: number, dy: number): Point2D[] {
  return points.map((p) => ({ x: p.x + dx, y: p.y + dy }))
}

/** 射线法判断点是否在多边形内 */
export function pointInPolygon(x: number, y: number, points: Point2D[]): boolean {
  let inside = false
  const n = points.length
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const pi = points[i]!
    const pj = points[j]!
    const intersect =
      pi.y > y !== pj.y > y &&
      x < ((pj.x - pi.x) * (y - pi.y)) / (pj.y - pi.y + Number.EPSILON) + pi.x
    if (intersect) inside = !inside
  }
  return inside
}

/** 点到线段的最近距离平方，返回最近点参数 t∈[0,1] 所在边 index */
export function nearestEdge(
  x: number,
  y: number,
  points: Point2D[],
): { edgeIndex: number; point: Point2D; distSq: number } {
  let bestDistSq = Infinity
  let bestIndex = 0
  let bestPoint: Point2D = points[0]!

  for (let i = 0; i < points.length; i++) {
    const a = points[i]!
    const b = points[(i + 1) % points.length]!
    const dx = b.x - a.x
    const dy = b.y - a.y
    const lenSq = dx * dx + dy * dy || 1
    let t = ((x - a.x) * dx + (y - a.y) * dy) / lenSq
    t = Math.max(0, Math.min(1, t))
    const px = a.x + t * dx
    const py = a.y + t * dy
    const dSq = (x - px) ** 2 + (y - py) ** 2
    if (dSq < bestDistSq) {
      bestDistSq = dSq
      bestIndex = i
      bestPoint = { x: px, y: py }
    }
  }

  return { edgeIndex: bestIndex, point: bestPoint, distSq: bestDistSq }
}

/** 偏移多边形（outward offset + miter limit，用于缝份预览） */
export function offsetPolygon(
  points: Point2D[],
  distance: number,
  miterLimit = 4,
): Point2D[] {
  const n = points.length
  if (n < 3) return points.map((p) => ({ ...p }))
  if (Math.abs(distance) < 1e-9) return points.map((p) => ({ ...p }))

  const clockwise = polygonSignedArea(points) > 0
  const absDist = Math.abs(distance)
  const offsetDist = distance >= 0 ? absDist : -absDist
  const result: Point2D[] = []

  for (let i = 0; i < n; i++) {
    const prev = points[(i - 1 + n) % n]!
    const curr = points[i]!
    const next = points[(i + 1) % n]!

    const dx1 = curr.x - prev.x
    const dy1 = curr.y - prev.y
    const dx2 = next.x - curr.x
    const dy2 = next.y - curr.y

    const n1 = edgeOutwardNormal(dx1, dy1, clockwise)
    const n2 = edgeOutwardNormal(dx2, dy2, clockwise)

    const bevelA = {
      x: curr.x + n1.x * offsetDist,
      y: curr.y + n1.y * offsetDist,
    }
    const bevelB = {
      x: curr.x + n2.x * offsetDist,
      y: curr.y + n2.y * offsetDist,
    }

    const cross = dx1 * dy2 - dy1 * dx2
    const isConvex = clockwise ? cross < 0 : cross > 0

    if (!isConvex) {
      result.push(bevelA, bevelB)
      continue
    }

    const miter = intersectLines(
      { x: prev.x + n1.x * offsetDist, y: prev.y + n1.y * offsetDist },
      { x: dx1, y: dy1 },
      bevelB,
      { x: dx2, y: dy2 },
    )

    if (!miter) {
      result.push(bevelA)
      continue
    }

    const miterLen = Math.hypot(miter.x - curr.x, miter.y - curr.y)
    if (miterLen > miterLimit * absDist + 1e-9) {
      result.push(bevelA, bevelB)
    } else {
      result.push(miter)
    }
  }

  return result
}

function polygonSignedArea(points: Point2D[]): number {
  let sum = 0
  const n = points.length
  for (let i = 0; i < n; i++) {
    const a = points[i]!
    const b = points[(i + 1) % n]!
    sum += a.x * b.y - b.x * a.y
  }
  return sum / 2
}

function edgeOutwardNormal(dx: number, dy: number, clockwise: boolean): Point2D {
  const len = Math.hypot(dx, dy) || 1
  if (clockwise) return { x: dy / len, y: -dx / len }
  return { x: -dy / len, y: dx / len }
}

function intersectLines(
  p1: Point2D,
  dir1: Point2D,
  p2: Point2D,
  dir2: Point2D,
): Point2D | null {
  const cross = dir1.x * dir2.y - dir1.y * dir2.x
  if (Math.abs(cross) < 1e-9) return null
  const dx = p2.x - p1.x
  const dy = p2.y - p1.y
  const t = (dx * dir2.y - dy * dir2.x) / cross
  return { x: p1.x + dir1.x * t, y: p1.y + dir1.y * t }
}
