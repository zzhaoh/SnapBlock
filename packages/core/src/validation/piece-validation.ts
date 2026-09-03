import type { CurveMode, PathVertex, PatternPiece, Point2D } from '../types.js'
import { flattenVertices, getEdgeModeAt, sampleEdgePolyline } from '../geometry/path.js'
import { boundingBox } from '../geometry/point.js'
import { edgeLength } from '../geometry/metrics.js'
import { resolveEdgeAllowances } from '../seams/allowance.js'
import { offsetPieceSeamOutline } from '../seams/offset-path.js'

export type ValidationSeverity = 'error' | 'warning'

export type ValidationIssueCode =
  | 'too_few_vertices'
  | 'degenerate_edge'
  | 'zero_area'
  | 'net_self_intersection'
  | 'seam_self_intersection'

export interface ValidationIssue {
  code: ValidationIssueCode
  severity: ValidationSeverity
  message: string
  /** 自交近似位置 */
  location?: Point2D
  /** 参与自交的两条边索引（原始顶点边） */
  edgeIndices?: [number, number]
}

export interface PieceValidationResult {
  pieceId: string
  pieceName: string
  valid: boolean
  issues: ValidationIssue[]
}

export interface EdgeMeasurementRow {
  edgeIndex: number
  mode: CurveMode
  lengthCm: number
}

export interface PieceMeasurementReport {
  pieceId: string
  pieceName: string
  /** 净样周长（各边弧长之和） */
  perimeterCm: number
  /** 净样面积（鞋带公式，基于采样折线） */
  netAreaCm2: number
  bboxWidthCm: number
  bboxHeightCm: number
  edges: EdgeMeasurementRow[]
}

export interface ValidatePieceOptions {
  defaultSeamAllowance?: number
  checkSeam?: boolean
  /** 曲线采样步数（自交检测） */
  sampleSteps?: number
}

const EPS = 1e-9

function orientation(a: Point2D, b: Point2D, c: Point2D): number {
  const v = (b.y - a.y) * (c.x - b.x) - (b.x - a.x) * (c.y - b.y)
  if (Math.abs(v) < EPS) return 0
  return v > 0 ? 1 : 2
}

function onSegment(a: Point2D, b: Point2D, c: Point2D): boolean {
  return (
    b.x <= Math.max(a.x, c.x) + EPS &&
    b.x + EPS >= Math.min(a.x, c.x) &&
    b.y <= Math.max(a.y, c.y) + EPS &&
    b.y + EPS >= Math.min(a.y, c.y)
  )
}

/** 两线段是否相交（含共线重叠） */
export function segmentsIntersect(a1: Point2D, a2: Point2D, b1: Point2D, b2: Point2D): boolean {
  const o1 = orientation(a1, a2, b1)
  const o2 = orientation(a1, a2, b2)
  const o3 = orientation(b1, b2, a1)
  const o4 = orientation(b1, b2, a2)

  if (o1 !== o2 && o3 !== o4) return true
  if (o1 === 0 && onSegment(a1, b1, a2)) return true
  if (o2 === 0 && onSegment(a1, b2, a2)) return true
  if (o3 === 0 && onSegment(b1, a1, b2)) return true
  if (o4 === 0 && onSegment(b1, a2, b2)) return true
  return false
}

function segmentMidpoint(a: Point2D, b: Point2D): Point2D {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
}

function segmentsAdjacent(i: number, j: number, segmentCount: number, closed: boolean): boolean {
  if (i === j) return true
  if (Math.abs(i - j) === 1) return true
  if (closed && segmentCount > 2 && ((i === 0 && j === segmentCount - 1) || (j === 0 && i === segmentCount - 1))) {
    return true
  }
  return false
}

export interface SelfIntersectionHit {
  segmentA: number
  segmentB: number
  point: Point2D
}

/** 折线自交检测（非相邻线段） */
export function findPolylineSelfIntersections(
  points: Point2D[],
  closed = true,
): SelfIntersectionHit[] {
  const n = points.length
  if (n < 3) return []

  const segmentCount = closed ? n : n - 1
  const hits: SelfIntersectionHit[] = []

  for (let i = 0; i < segmentCount; i++) {
    const a1 = points[i]!
    const a2 = points[(i + 1) % n]!
    for (let j = i + 1; j < segmentCount; j++) {
      if (segmentsAdjacent(i, j, segmentCount, closed)) continue
      const b1 = points[j]!
      const b2 = points[(j + 1) % n]!
      if (segmentsIntersect(a1, a2, b1, b2)) {
        hits.push({
          segmentA: i,
          segmentB: j,
          point: segmentMidpoint(a1, a2),
        })
      }
    }
  }

  return hits
}

export function polygonSignedArea(points: Point2D[]): number {
  let sum = 0
  const n = points.length
  for (let i = 0; i < n; i++) {
    const a = points[i]!
    const b = points[(i + 1) % n]!
    sum += a.x * b.y - b.x * a.y
  }
  return sum / 2
}

/** 按原始边采样后检测自交（同一边内的采样段互不检测） */
export function findPathSelfIntersections(
  vertices: PathVertex[],
  sampleSteps = 24,
): SelfIntersectionHit[] {
  const n = vertices.length
  if (n < 3) return []

  type TaggedSegment = { edgeIndex: number; a: Point2D; b: Point2D }
  const segments: TaggedSegment[] = []

  for (let edge = 0; edge < n; edge++) {
    const dense = getEdgeModeAt(vertices, edge) !== 'line'
    const steps = dense ? sampleSteps : Math.max(4, Math.floor(sampleSteps / 4))
    const poly = sampleEdgePolyline(vertices, edge, true, steps)
    for (let i = 0; i < poly.length - 1; i++) {
      segments.push({ edgeIndex: edge, a: poly[i]!, b: poly[i + 1]! })
    }
  }

  const hits: SelfIntersectionHit[] = []
  for (let i = 0; i < segments.length; i++) {
    for (let j = i + 1; j < segments.length; j++) {
      const sa = segments[i]!
      const sb = segments[j]!
      if (sa.edgeIndex === sb.edgeIndex) continue
      if (segmentsAdjacent(sa.edgeIndex, sb.edgeIndex, n, true)) continue
      if (segmentsIntersect(sa.a, sa.b, sb.a, sb.b)) {
        hits.push({
          segmentA: sa.edgeIndex,
          segmentB: sb.edgeIndex,
          point: segmentMidpoint(sa.a, sa.b),
        })
      }
    }
  }
  return hits
}

/** 校验裁片几何（闭合、退化、自交） */
export function validatePatternPiece(
  piece: PatternPiece,
  options: ValidatePieceOptions = {},
): PieceValidationResult {
  const issues: ValidationIssue[] = []
  const sampleSteps = options.sampleSteps ?? 24

  if (piece.vertices.length < 3) {
    issues.push({
      code: 'too_few_vertices',
      severity: 'error',
      message: `顶点数不足（${piece.vertices.length}），闭合裁片至少需要 3 个顶点`,
    })
    return { pieceId: piece.id, pieceName: piece.name, valid: false, issues }
  }

  for (let i = 0; i < piece.vertices.length; i++) {
    const len = edgeLength(piece.vertices, i, true)
    if (len < 1e-6) {
      issues.push({
        code: 'degenerate_edge',
        severity: 'error',
        message: `边 ${i + 1} 长度接近 0，存在退化边`,
      })
    }
  }

  const flat = flattenVertices(piece.vertices, true, sampleSteps)
  const area = Math.abs(polygonSignedArea(flat))
  if (area < 1e-6) {
    issues.push({
      code: 'zero_area',
      severity: 'error',
      message: '裁片面积接近 0，可能未正确闭合或顶点共线',
    })
  }

  const netHits = findPathSelfIntersections(piece.vertices, sampleSteps)
  if (netHits.length > 0) {
    const first = netHits[0]!
    issues.push({
      code: 'net_self_intersection',
      severity: 'error',
      message: `净样轮廓自交（检测到 ${netHits.length} 处）`,
      location: first.point,
      edgeIndices: [first.segmentA, first.segmentB],
    })
  }

  if (options.checkSeam !== false) {
    const defaultCm = piece.defaultSeamAllowance ?? options.defaultSeamAllowance ?? 0
    const allowances = resolveEdgeAllowances(piece, defaultCm)
    const maxAllowance = Math.max(...allowances, 0)
    if (maxAllowance > 1e-6) {
      const seamOutline = offsetPieceSeamOutline(piece.vertices, allowances, {
        stepsPerEdge: sampleSteps,
      })
      if (seamOutline.length >= 3) {
        const seamHits = findPolylineSelfIntersections(seamOutline, true)
        if (seamHits.length > 0) {
          const first = seamHits[0]!
          issues.push({
            code: 'seam_self_intersection',
            severity: 'warning',
            message: `毛样（缝份）外轮廓自交（${seamHits.length} 处），尖角或缝份过大`,
            location: first.point,
          })
        }
      }
    }
  }

  return {
    pieceId: piece.id,
    pieceName: piece.name,
    valid: issues.every((i) => i.severity !== 'error'),
    issues,
  }
}

export function validatePatternPieces(
  pieces: PatternPiece[],
  options: ValidatePieceOptions = {},
): PieceValidationResult[] {
  return pieces.map((piece) => validatePatternPiece(piece, options))
}

/** 尺寸 / 围度报告 */
export function buildPieceMeasurementReport(piece: PatternPiece): PieceMeasurementReport {
  const n = piece.vertices.length
  const edges: EdgeMeasurementRow[] = []
  let perimeterCm = 0

  for (let i = 0; i < n; i++) {
    const len = edgeLength(piece.vertices, i, true)
    perimeterCm += len
    edges.push({
      edgeIndex: i,
      mode: getEdgeModeAt(piece.vertices, i),
      lengthCm: len,
    })
  }

  const flat = flattenVertices(piece.vertices, true, 24)
  const bb = boundingBox(flat)

  return {
    pieceId: piece.id,
    pieceName: piece.name,
    perimeterCm,
    netAreaCm2: Math.abs(polygonSignedArea(flat)),
    bboxWidthCm: bb.width,
    bboxHeightCm: bb.height,
    edges,
  }
}

export function buildPieceMeasurementReports(pieces: PatternPiece[]): PieceMeasurementReport[] {
  return pieces.map(buildPieceMeasurementReport)
}
