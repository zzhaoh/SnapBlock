import type { CurveMode, PathVertex, PatternPiece, Point2D } from '../types.js'
import { flattenVertices, getEdgeModeAt } from '../geometry/path.js'
import { boundingBox } from '../geometry/point.js'
import { polygonSignedArea, type SelfIntersectionHit } from '../geometry/intersections.js'
import { edgeLength } from '../geometry/metrics.js'
import { resolveEdgeAllowances } from '../seams/allowance.js'
import { cachedPathTopology, offsetPieceSeamOutline, SeamOutlineError } from '../seams/offset-path.js'

export type ValidationSeverity = 'error' | 'warning'

export type ValidationIssueCode =
  | 'too_few_vertices'
  | 'degenerate_edge'
  | 'zero_area'
  | 'invalid_geometry'
  | 'net_self_intersection'
  | 'invalid_seam'
  | 'seam_topology'
  | 'seam_generation_failed'

export interface ValidationIssue {
  code: ValidationIssueCode
  severity: ValidationSeverity
  message: string
  location?: Point2D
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
  perimeterCm: number
  netAreaCm2: number
  bboxWidthCm: number
  bboxHeightCm: number
  edges: EdgeMeasurementRow[]
}

export interface ValidatePieceOptions {
  defaultSeamAllowance?: number
  checkSeam?: boolean
  toleranceCm?: number
}

export function findPathSelfIntersections(vertices: PathVertex[], toleranceCm = 0.005): SelfIntersectionHit[] {
  const topology = cachedPathTopology(vertices, { toleranceCm })
  if (!topology.resolved) throw new Error('净样曲线距离过近，无法确认是否自交。')
  return topology.intersections
}

export function validatePatternPiece(
  piece: PatternPiece,
  options: ValidatePieceOptions = {},
): PieceValidationResult {
  const issues: ValidationIssue[] = []
  const result = () => ({
    pieceId: piece.id, pieceName: piece.name,
    valid: issues.every((issue) => issue.severity !== 'error'), issues,
  })
  if (piece.vertices.length < 3) {
    issues.push({ code: 'too_few_vertices', severity: 'error', message: '闭合裁片至少需要 3 个顶点。' })
    return result()
  }
  let topology: ReturnType<typeof cachedPathTopology>
  const checkSeam = options.checkSeam !== false
  const allowances = checkSeam
    ? resolveEdgeAllowances(piece, options.defaultSeamAllowance ?? 0)
    : null
  const maxOffsetCm = allowances ? Math.max(0, ...allowances) : 0
  try {
    topology = cachedPathTopology(piece.vertices, {
      toleranceCm: options.toleranceCm,
      maxOffsetCm,
    })
    if (!topology.resolved) throw new Error('净样曲线距离过近，无法确认是否自交；请调整曲线后重试。')
  } catch (error) {
    issues.push({
      code: 'invalid_geometry', severity: 'error',
      message: error instanceof Error ? error.message : '净样曲线无法解析。',
    })
    return result()
  }
  for (let i = 0; i < piece.vertices.length; i++) {
    if (edgeLength(piece.vertices, i, true) < 1e-6) {
      issues.push({ code: 'degenerate_edge', severity: 'error', message: `边 ${i + 1} 长度接近 0，存在退化边。` })
    }
  }
  if (Math.abs(polygonSignedArea(topology.samples.flatMap((edge) => edge.slice(0, -1)))) < 1e-6) {
    issues.push({ code: 'zero_area', severity: 'error', message: '裁片面积接近 0，可能未正确闭合或顶点共线。' })
  }
  const hits = topology.intersections
  if (hits.length) {
    const first = hits[0]!
    issues.push({
      code: 'net_self_intersection', severity: 'error',
      message: `净样轮廓自交或重叠（检测到 ${hits.length} 处）。`,
      location: first.point, edgeIndices: [first.segmentA, first.segmentB],
    })
  }
  if (allowances && !issues.length) {
    try {
      offsetPieceSeamOutline(piece.vertices, allowances, {
        toleranceCm: options.toleranceCm,
        topology,
      })
    } catch (error) {
      if (!(error instanceof SeamOutlineError)) throw error
      issues.push({ code: error.code, severity: 'error', message: error.message })
    }
  }
  return result()
}

export function validatePatternPieces(
  pieces: PatternPiece[],
  options: ValidatePieceOptions = {},
): PieceValidationResult[] {
  return pieces.map((piece) => validatePatternPiece(piece, options))
}

export function buildPieceMeasurementReport(piece: PatternPiece): PieceMeasurementReport {
  const edges: EdgeMeasurementRow[] = []
  let perimeterCm = 0
  for (let i = 0; i < piece.vertices.length; i++) {
    const len = edgeLength(piece.vertices, i, true)
    perimeterCm += len
    edges.push({ edgeIndex: i, mode: getEdgeModeAt(piece.vertices, i), lengthCm: len })
  }
  const flat = flattenVertices(piece.vertices, true, 24)
  const bb = boundingBox(flat)
  return {
    pieceId: piece.id, pieceName: piece.name, perimeterCm,
    netAreaCm2: Math.abs(polygonSignedArea(flat)),
    bboxWidthCm: bb.width, bboxHeightCm: bb.height, edges,
  }
}

export function buildPieceMeasurementReports(pieces: PatternPiece[]): PieceMeasurementReport[] {
  return pieces.map(buildPieceMeasurementReport)
}
