import type { PathVertex, PatternPiece, Point2D } from '../types.js'
import { cloneVertex } from '../geometry/path.js'
import { centroid } from '../geometry/point.js'
import { normalizeGrainAngleDeg } from '../geometry/grain.js'

function transformPoint(
  p: Point2D,
  center: Point2D,
  map: (dx: number, dy: number) => Point2D,
): Point2D {
  const dx = p.x - center.x
  const dy = p.y - center.y
  const next = map(dx, dy)
  return { x: center.x + next.x, y: center.y + next.y }
}

function rotatePathVertex(v: PathVertex, center: Point2D, cos: number, sin: number): PathVertex {
  const rot = (p: Point2D) =>
    transformPoint(p, center, (dx, dy) => ({
      x: dx * cos - dy * sin,
      y: dx * sin + dy * cos,
    }))
  const next: PathVertex = {
    ...cloneVertex(v),
    x: rot(v).x,
    y: rot(v).y,
  }
  if (v.handleIn) next.handleIn = rot(v.handleIn)
  if (v.handleOut) next.handleOut = rot(v.handleOut)
  return next
}

function scalePathVertex(v: PathVertex, center: Point2D, factor: number): PathVertex {
  const scale = (p: Point2D) =>
    transformPoint(p, center, (dx, dy) => ({ x: dx * factor, y: dy * factor }))
  const next: PathVertex = {
    ...cloneVertex(v),
    x: scale(v).x,
    y: scale(v).y,
  }
  if (v.handleIn) next.handleIn = scale(v.handleIn)
  if (v.handleOut) next.handleOut = scale(v.handleOut)
  return next
}

/** 绕中心旋转顶点（含控制柄） */
export function rotateVertices(
  vertices: PathVertex[],
  center: Point2D,
  angleDeg: number,
): PathVertex[] {
  const rad = (angleDeg * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  return vertices.map((v) => rotatePathVertex(v, center, cos, sin))
}

/** 以中心缩放顶点（含控制柄） */
export function scaleVertices(
  vertices: PathVertex[],
  center: Point2D,
  factor: number,
): PathVertex[] {
  if (Math.abs(factor) < 1e-9) return vertices.map((v) => ({ ...cloneVertex(v) }))
  return vertices.map((v) => scalePathVertex(v, center, factor))
}

function defaultPieceCenter(piece: PatternPiece): Point2D {
  const verts = piece.vertices
  if (verts.length === 0) return { x: 0, y: 0 }
  return centroid(verts.map((v) => ({ x: v.x, y: v.y })))
}

/** 旋转整片裁片（含结构点、布纹角） */
export function rotatePatternPiece(
  piece: PatternPiece,
  angleDeg: number,
  center?: Point2D,
): PatternPiece {
  const pivot = center ?? defaultPieceCenter(piece)
  const structurePoints = piece.structurePoints?.map((sp) => {
    const rotated = rotateVertices([{ x: sp.x, y: sp.y }], pivot, angleDeg)[0]!
    return { ...sp, x: rotated.x, y: rotated.y }
  })

  return {
    ...piece,
    vertices: rotateVertices(piece.vertices, pivot, angleDeg),
    ...(structurePoints ? { structurePoints } : {}),
    ...(piece.grainAngle !== undefined
      ? { grainAngle: normalizeGrainAngleDeg(piece.grainAngle + angleDeg) }
      : {}),
  }
}

/** 缩放整片裁片（含结构点；布纹角不变） */
export function scalePatternPiece(
  piece: PatternPiece,
  factor: number,
  center?: Point2D,
): PatternPiece {
  const pivot = center ?? defaultPieceCenter(piece)
  const structurePoints = piece.structurePoints?.map((sp) => {
    const scaled = scaleVertices([{ x: sp.x, y: sp.y }], pivot, factor)[0]!
    return { ...sp, x: scaled.x, y: scaled.y }
  })

  return {
    ...piece,
    vertices: scaleVertices(piece.vertices, pivot, factor),
    ...(structurePoints ? { structurePoints } : {}),
  }
}
