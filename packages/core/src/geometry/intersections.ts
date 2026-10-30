import { orient2d } from 'robust-predicates'
import type { PathVertex, Point2D } from '../types.js'
import { getEdgeMode, samplePathEdgesAdaptive } from './path.js'

function onSegment(a: Point2D, p: Point2D, b: Point2D): boolean {
  return p.x >= Math.min(a.x, b.x) && p.x <= Math.max(a.x, b.x)
    && p.y >= Math.min(a.y, b.y) && p.y <= Math.max(a.y, b.y)
}

export function segmentsIntersect(a: Point2D, b: Point2D, c: Point2D, d: Point2D): boolean {
  const abC = orient2d(a.x, a.y, b.x, b.y, c.x, c.y)
  const abD = orient2d(a.x, a.y, b.x, b.y, d.x, d.y)
  const cdA = orient2d(c.x, c.y, d.x, d.y, a.x, a.y)
  const cdB = orient2d(c.x, c.y, d.x, d.y, b.x, b.y)
  if (Math.sign(abC) * Math.sign(abD) < 0 && Math.sign(cdA) * Math.sign(cdB) < 0) return true
  return (abC === 0 && onSegment(a, c, b)) || (abD === 0 && onSegment(a, d, b))
    || (cdA === 0 && onSegment(c, a, d)) || (cdB === 0 && onSegment(c, b, d))
}

export interface SelfIntersectionHit {
  segmentA: number
  segmentB: number
  point: Point2D
}

export function findPolylineSelfIntersections(points: Point2D[], closed = true): SelfIntersectionHit[] {
  let n = points.length
  if (n > 1 && points[0]!.x === points[n - 1]!.x && points[0]!.y === points[n - 1]!.y) n--
  if (n < 3) return []
  const count = closed ? n : n - 1
  const hits: SelfIntersectionHit[] = []
  for (let i = 0; i < count; i++) {
    const a = points[i]!
    const b = points[(i + 1) % n]!
    for (let j = i + 1; j < count; j++) {
      const c = points[j]!
      const d = points[(j + 1) % n]!
      const adjacent = j === i + 1 || (closed && i === 0 && j === count - 1)
      if (adjacent) {
        const [left, center, right] = j === i + 1 ? [a, b, d] : [c, d, b]
        if (orient2d(left.x, left.y, center.x, center.y, right.x, right.y) !== 0) continue
        if ((left.x - center.x) * (right.x - center.x) + (left.y - center.y) * (right.y - center.y) <= 0) continue
      } else if (!segmentsIntersect(a, b, c, d)) continue
      hits.push({ segmentA: i, segmentB: j, point: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } })
    }
  }
  return hits
}

function distanceSquared(p: Point2D, a: Point2D, b: Point2D): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const lengthSquared = dx * dx + dy * dy
  const t = lengthSquared > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSquared)) : 0
  return (p.x - a.x - t * dx) ** 2 + (p.y - a.y - t * dy) ** 2
}

function separatedAtVertex(first: Point2D[], second: Point2D[], center: Point2D): boolean {
  for (const direction of [...first, ...second]) {
    if (direction.x === center.x && direction.y === center.y) continue
    const side = (p: Point2D) => Math.sign(orient2d(center.x, center.y, direction.x, direction.y, p.x, p.y))
    const a = first.map(side)
    const b = second.map(side)
    if (!((a.every((s) => s >= 0) && b.every((s) => s <= 0))
      || (a.every((s) => s <= 0) && b.every((s) => s >= 0)))) continue
    const project = (p: Point2D) => (p.x - center.x) * (direction.x - center.x) + (p.y - center.y) * (direction.y - center.y)
    const aBoundary = first.filter((_, i) => a[i] === 0).map(project)
    const bBoundary = second.filter((_, i) => b[i] === 0).map(project)
    if (Math.max(...aBoundary) <= Math.min(...bBoundary) || Math.max(...bBoundary) <= Math.min(...aBoundary)) return true
  }
  return false
}

export function inspectPathTopology(
  vertices: PathVertex[],
  options: { toleranceCm?: number; maxOffsetCm?: number } = {},
): { samples: Point2D[][]; intersections: SelfIntersectionHit[]; resolved: boolean } {
  let tolerance = options.toleranceCm ?? 0.005
  for (let pass = 0; ; pass++) {
    const bounds: Point2D[][] = []
    const samples = samplePathEdgesAdaptive(vertices, {
      ...options, toleranceCm: tolerance, onSegmentBounds: (hull) => bounds.push(hull),
    })
    const points = samples.flatMap((edge) => edge.slice(0, -1))
    const indices = samples.flatMap((edge, i) => edge.slice(0, -1).map(() => i))
    const intersections = findPolylineSelfIntersections(points).map((hit) => ({
      ...hit, segmentA: indices[hit.segmentA]!, segmentB: indices[hit.segmentB]!,
    }))
    if (intersections.length) return { samples, intersections, resolved: true }
    let uncertain = bounds.some((hull, i) =>
      !separatedAtVertex(hull, bounds[(i + 1) % bounds.length]!, points[(i + 1) % points.length]!),
    )
    for (let i = 0; i < points.length && !uncertain; i++) {
      const a = points[i]!
      const b = points[(i + 1) % points.length]!
      for (let j = i + 2; j < points.length; j++) {
        if (i === 0 && j === points.length - 1) continue
        const bound = (Number(getEdgeMode(vertices[indices[i]!]!) !== 'line')
          + Number(getEdgeMode(vertices[indices[j]!]!) !== 'line')) * tolerance / 2
        if (bound === 0) continue
        const c = points[j]!
        const d = points[(j + 1) % points.length]!
        if (Math.min(a.x, b.x) > Math.max(c.x, d.x) + bound || Math.min(c.x, d.x) > Math.max(a.x, b.x) + bound
          || Math.min(a.y, b.y) > Math.max(c.y, d.y) + bound || Math.min(c.y, d.y) > Math.max(a.y, b.y) + bound) continue
        if (Math.min(distanceSquared(a, c, d), distanceSquared(b, c, d), distanceSquared(c, a, b), distanceSquared(d, a, b)) <= bound ** 2) {
          uncertain = true
          break
        }
      }
    }
    if (!uncertain || pass >= 7) return { samples, intersections, resolved: !uncertain }
    // 显示容差不能证明拓扑；接近采样误差的边必须继续细分，不能判作无自交。
    tolerance /= 4
  }
}

export function polygonSignedArea(points: Point2D[]): number {
  if (points.length < 3) return 0
  const origin = points[0]!
  let sum = 0
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i]!
    const b = points[i + 1]!
    sum += (a.x - origin.x) * (b.y - origin.y) - (b.x - origin.x) * (a.y - origin.y)
  }
  return sum / 2
}
