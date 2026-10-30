import polygonClipping, { type Polygon } from 'polygon-clipping'
import type { PathVertex, Point2D } from '../types.js'
import { findPolylineSelfIntersections, inspectPathTopology, polygonSignedArea } from '../geometry/intersections.js'

export interface OffsetPathOptions {
  toleranceCm?: number
  miterLimit?: number
}

export class SeamOutlineError extends Error {
  constructor(
    readonly code: 'net_self_intersection' | 'invalid_seam' | 'seam_topology' | 'seam_generation_failed',
    message: string,
  ) {
    super(message)
    this.name = 'SeamOutlineError'
  }
}

function rounded(p: Point2D): Point2D {
  const x = Math.round(p.x * 1e8) / 1e8
  const y = Math.round(p.y * 1e8) / 1e8
  if (!Number.isFinite(x) || !Number.isFinite(y)) throw new SeamOutlineError('invalid_seam', '坐标或缝份宽度超出可计算范围。')
  return { x, y }
}

function dedupe(points: Point2D[]): Point2D[] {
  return points.filter((p, i) => {
    const previous = points[(i - 1 + points.length) % points.length]!
    return p.x !== previous.x || p.y !== previous.y
  })
}

export function offsetPathVertices(
  vertices: PathVertex[],
  edgeAllowances: number[],
  options: OffsetPathOptions = {},
): Point2D[] {
  const miterLimit = options.miterLimit ?? 4
  const allowances = vertices.map((_, i) => edgeAllowances[i] ?? 0)
  if (allowances.some((value) => !Number.isFinite(value) || value < 0)
    || !Number.isFinite(miterLimit) || miterLimit < 1) {
    throw new SeamOutlineError('invalid_seam', '缝份宽度必须是非负有限数，尖角限制必须不小于 1。')
  }
  if (vertices.length < 3) throw new SeamOutlineError('invalid_seam', '闭合裁片至少需要 3 个顶点。')
  let samples: Point2D[][]
  try {
    const topology = inspectPathTopology(vertices, {
      toleranceCm: options.toleranceCm,
      maxOffsetCm: Math.max(...allowances),
    })
    if (topology.intersections.length) {
      throw new SeamOutlineError('net_self_intersection', '净样轮廓自交或重叠，无法生成毛样；请先调整净样。')
    }
    if (!topology.resolved) {
      throw new SeamOutlineError('seam_generation_failed', '净样曲线距离过近，无法确认是否自交；请调整曲线后重试。')
    }
    samples = topology.samples.map((edge) => edge.map(rounded).filter((p, i, points) =>
      i === 0 || p.x !== points[i - 1]!.x || p.y !== points[i - 1]!.y,
    ))
  } catch (error) {
    if (error instanceof SeamOutlineError) throw error
    throw new SeamOutlineError('seam_generation_failed', error instanceof Error ? error.message : '曲线采样失败。')
  }
  if (samples.some((edge) => edge.length < 2)) {
    throw new SeamOutlineError('invalid_seam', '净样包含退化边，无法生成缝份。')
  }
  const points = samples.flatMap((edge) => edge.slice(0, -1))
  const widths = samples.flatMap((edge, i) => edge.slice(0, -1).map(() => allowances[i]!))
  if (findPolylineSelfIntersections(points).length) {
    throw new SeamOutlineError('net_self_intersection', '净样轮廓自交或重叠，无法生成毛样；请先调整净样。')
  }
  const area = polygonSignedArea(points)
  if (!Number.isFinite(area) || Math.abs(area) < 1e-10) {
    throw new SeamOutlineError('invalid_seam', '净样面积接近零，无法生成缝份。')
  }
  if (allowances.every((value) => value === 0)) return points

  const sign = area > 0 ? 1 : -1
  const directions = points.map((p, i) => {
    const q = points[(i + 1) % points.length]!
    const len = Math.hypot(q.x - p.x, q.y - p.y)
    return { x: (q.x - p.x) / len, y: (q.y - p.y) / len }
  })
  const polygons: Polygon[] = []
  function addPolygon(ring: Point2D[]) {
    const clean = dedupe(ring.map(rounded))
    if (clean.length >= 3 && Math.abs(polygonSignedArea(clean)) > 1e-14) {
      polygons.push([clean.map((p) => [p.x, p.y])])
    }
  }
  addPolygon(points)
  const starts: Point2D[] = []
  const ends: Point2D[] = []
  for (let i = 0; i < points.length; i++) {
    const p = points[i]!
    const q = points[(i + 1) % points.length]!
    const dir = directions[i]!
    const dx = sign * dir.y * widths[i]!
    const dy = -sign * dir.x * widths[i]!
    const start = rounded({ x: p.x + dx, y: p.y + dy })
    const end = rounded({ x: q.x + dx, y: q.y + dy })
    starts.push(start)
    ends.push(end)
    if (widths[i]! > 0) addPolygon([p, q, end, start])
  }
  for (let i = 0; i < points.length; i++) {
    const prev = (i - 1 + points.length) % points.length
    const incoming = directions[prev]!
    const outgoing = directions[i]!
    const cross = incoming.x * outgoing.y - incoming.y * outgoing.x
    // 凹角由缝份带的并集裁掉重叠；只在凸角补连接，避免反向延长线生成尖刺。
    if (sign * cross <= 1e-12) continue
    const vertex = points[i]!
    const a = ends[prev]!
    const b = starts[i]!
    const dx = b.x - a.x
    const dy = b.y - a.y
    const t = (dx * outgoing.y - dy * outgoing.x) / cross
    const u = (dx * incoming.y - dy * incoming.x) / cross
    const miter = { x: a.x + incoming.x * t, y: a.y + incoming.y * t }
    const limit = miterLimit * Math.max(widths[prev]!, widths[i]!)
    if (t >= -1e-8 && u <= 1e-8 && Math.hypot(miter.x - vertex.x, miter.y - vertex.y) <= limit) {
      addPolygon([vertex, a, miter, b])
    } else {
      addPolygon([vertex, a, b])
    }
  }

  let merged: ReturnType<typeof polygonClipping.union> = [polygons[0]!]
  try {
    // 分批丢弃内部重叠边，避免宽缝份在高曲率处产生平方级交点。
    for (let i = 1; i < polygons.length; i += 32) {
      merged = polygonClipping.union(merged, polygons.slice(i, i + 32))
    }
  } catch {
    throw new SeamOutlineError('seam_generation_failed', '缝份轮廓合并失败，请调整曲线或缝份宽度后重试。')
  }
  if (merged.length !== 1 || merged[0]!.length !== 1) {
    throw new SeamOutlineError('seam_topology', '缝份生成了多个轮廓或孔洞，无法作为单片毛样；请调整曲线或缝份宽度。')
  }
  const ring = merged[0]![0]!.map(([x, y]) => rounded({ x, y }))
  if (ring.length > 1 && ring[0]!.x === ring.at(-1)!.x && ring[0]!.y === ring.at(-1)!.y) ring.pop()
  const outline = dedupe(ring)
  if (outline.length < 3 || findPolylineSelfIntersections(outline).length) {
    throw new SeamOutlineError('seam_topology', '缝份轮廓退化或自交，无法作为毛样。')
  }
  return outline
}

const outlineCache = new Map<string, Point2D[]>()

export function offsetPieceSeamOutline(
  vertices: PathVertex[],
  edgeAllowances: number[],
  options: OffsetPathOptions = {},
): Point2D[] {
  const key = JSON.stringify(
    [vertices, edgeAllowances, options.toleranceCm ?? 0.005, options.miterLimit ?? 4],
    (_, value: unknown) => typeof value === 'number' && !Number.isFinite(value) ? String(value) : value,
  )
  const cached = outlineCache.get(key)
  if (cached) return cached.map((point) => ({ ...point }))
  const outline = offsetPathVertices(vertices, edgeAllowances, options)
  // 画布与校验共用计算结果；按内容键控，避免拖拽原地修改控制柄后命中旧轮廓。
  if (outlineCache.size >= 32) outlineCache.delete(outlineCache.keys().next().value!)
  outlineCache.set(key, outline.map((point) => ({ ...point })))
  return outline
}
