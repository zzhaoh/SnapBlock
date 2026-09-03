import type { PathVertex, Point2D } from '../types.js'
import { flattenVertices, getEdgeModeAt, sampleEdgePolyline } from '../geometry/path.js'

export interface OffsetPathOptions {
  /** 曲线边采样步数 */
  stepsPerEdge?: number
  miterLimit?: number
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

function tangentAt(samples: Point2D[], index: number): Point2D {
  if (samples.length < 2) return { x: 1, y: 0 }
  if (index <= 0) {
    const a = samples[0]!
    const b = samples[1]!
    return { x: b.x - a.x, y: b.y - a.y }
  }
  if (index >= samples.length - 1) {
    const a = samples[samples.length - 2]!
    const b = samples[samples.length - 1]!
    return { x: b.x - a.x, y: b.y - a.y }
  }
  const a = samples[index - 1]!
  const b = samples[index + 1]!
  return { x: b.x - a.x, y: b.y - a.y }
}

function offsetPoint(pt: Point2D, tangent: Point2D, distance: number, clockwise: boolean): Point2D {
  const n = edgeOutwardNormal(tangent.x, tangent.y, clockwise)
  return { x: pt.x + n.x * distance, y: pt.y + n.y * distance }
}

function joinCorner(
  vertex: Point2D,
  tanIn: Point2D,
  tanOut: Point2D,
  allowanceIn: number,
  allowanceOut: number,
  clockwise: boolean,
  miterLimit: number,
): Point2D[] {
  const n1 = edgeOutwardNormal(tanIn.x, tanIn.y, clockwise)
  const n2 = edgeOutwardNormal(tanOut.x, tanOut.y, clockwise)

  const bevelA = { x: vertex.x + n1.x * allowanceIn, y: vertex.y + n1.y * allowanceIn }
  const bevelB = { x: vertex.x + n2.x * allowanceOut, y: vertex.y + n2.y * allowanceOut }

  const cross = tanIn.x * tanOut.y - tanIn.y * tanOut.x
  const isConvex = clockwise ? cross < 0 : cross > 0

  if (!isConvex) return [bevelA, bevelB]

  const miter = intersectLines(bevelA, tanIn, bevelB, tanOut)
  if (!miter) return [bevelA]

  const miterLen = Math.max(
    Math.hypot(miter.x - vertex.x, miter.y - vertex.y),
    Math.hypot(miter.x - bevelA.x, miter.y - bevelA.y),
  )
  const limit = miterLimit * Math.max(allowanceIn, allowanceOut, 1e-9)
  if (miterLen > limit + 1e-9) return [bevelA, bevelB]
  return [miter]
}

/**
 * 曲线级等距外扩（逐边缝份宽度），输出闭合折线供毛样线渲染。
 */
export function offsetPathVertices(
  vertices: PathVertex[],
  edgeAllowances: number[],
  options: OffsetPathOptions = {},
): Point2D[] {
  const stepsPerEdge = options.stepsPerEdge ?? 32
  const miterLimit = options.miterLimit ?? 4
  const n = vertices.length
  if (n < 3) return vertices.map((v) => ({ x: v.x, y: v.y }))

  const flat = flattenVertices(vertices, true, 8)
  const clockwise = polygonSignedArea(flat) > 0

  const edgeSamples: Point2D[][] = []
  for (let i = 0; i < n; i++) {
    const steps = edgeNeedsDenseSampling(vertices, i) ? stepsPerEdge : Math.max(4, Math.floor(stepsPerEdge / 4))
    edgeSamples.push(sampleEdgePolyline(vertices, i, true, steps))
  }

  const result: Point2D[] = []

  for (let i = 0; i < n; i++) {
    const allowance = edgeAllowances[i] ?? 0
    const samples = edgeSamples[i]!
    if (samples.length < 2) continue

    const prevEdge = (i - 1 + n) % n
    const prevSamples = edgeSamples[prevEdge]!
    const vertex = vertices[i]!
    const allowancePrev = edgeAllowances[prevEdge] ?? 0

    const tanIn = tangentAt(prevSamples, prevSamples.length - 1)
    const tanOut = tangentAt(samples, 0)
    result.push(
      ...joinCorner(vertex, tanIn, tanOut, allowancePrev, allowance, clockwise, miterLimit),
    )

    for (let j = 1; j < samples.length; j++) {
      const pt = samples[j]!
      const tan = tangentAt(samples, j)
      if (Math.abs(allowance) < 1e-9) {
        result.push({ x: pt.x, y: pt.y })
      } else {
        result.push(offsetPoint(pt, tan, allowance, clockwise))
      }
    }
  }

  return dedupeAdjacent(result)
}

function dedupeAdjacent(points: Point2D[], eps = 1e-6): Point2D[] {
  if (points.length === 0) return []
  const out: Point2D[] = [points[0]!]
  for (let i = 1; i < points.length; i++) {
    const p = points[i]!
    const last = out[out.length - 1]!
    if (Math.hypot(p.x - last.x, p.y - last.y) > eps) out.push(p)
  }
  return out
}

export function offsetPieceSeamOutline(
  vertices: PathVertex[],
  edgeAllowances: number[],
  options?: OffsetPathOptions,
): Point2D[] {
  const maxAllowance = Math.max(...edgeAllowances, 0)
  if (maxAllowance < 1e-9) {
    return vertices.map((v) => ({ x: v.x, y: v.y }))
  }
  return offsetPathVertices(vertices, edgeAllowances, options)
}

export function edgeNeedsDenseSampling(vertices: PathVertex[], edgeIndex: number): boolean {
  return getEdgeModeAt(vertices, edgeIndex) !== 'line'
}
