import type { Point2D } from '../types.js'

const EPS = 1e-6

function dist(a: Point2D, b: Point2D): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

/** 两线段交点；共线重叠时取 b1 若其在 ab 上 */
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

interface EdgeHit {
  point: Point2D
  edgeIndex: number
  t: number
}

/**
 * 用线段将多边形切成两片（线段两端需在多边形边界上或穿过边界两次）。
 * 返回两片新多边形，失败返回 null。
 */
export function splitPolygonBySegment(
  points: Point2D[],
  cutA: Point2D,
  cutB: Point2D,
): [Point2D[], Point2D[]] | null {
  const n = points.length
  if (n < 3) return null

  const hits: EdgeHit[] = []

  for (let i = 0; i < n; i++) {
    const p1 = points[i]!
    const p2 = points[(i + 1) % n]!
    const hit = segmentIntersection(p1, p2, cutA, cutB)
    if (!hit) continue

    const edgeLen = dist(p1, p2) || 1
    const t = dist(p1, hit) / edgeLen
    if (t < EPS || t > 1 - EPS) continue

    hits.push({ point: hit, edgeIndex: i, t })
  }

  if (hits.length < 2) return null

  hits.sort((a, b) => a.edgeIndex - b.edgeIndex || a.t - b.t)
  const h1 = hits[0]!
  const h2 = hits[1]!

  const poly1: Point2D[] = []
  const poly2: Point2D[] = []

  let i = h1.edgeIndex
  poly1.push({ ...h1.point })
  while (true) {
    i = (i + 1) % n
    poly1.push({ ...points[i]! })
    if (i === h2.edgeIndex) {
      poly1.push({ ...h2.point })
      break
    }
  }

  poly2.push({ ...h2.point })
  i = h2.edgeIndex
  while (true) {
    i = (i + 1) % n
    poly2.push({ ...points[i]! })
    if (i === h1.edgeIndex) {
      poly2.push({ ...h1.point })
      break
    }
  }

  if (poly1.length < 3 || poly2.length < 3) return null
  return [poly1, poly2]
}
