import type { PathVertex, PatternPiece, Point2D } from '../types.js'
import { cloneVertex, flattenVertices, translateVertices } from '../geometry/path.js'
import { boundingBox, centroid } from '../geometry/point.js'
import { normalizeGrainAngleDeg } from '../geometry/grain.js'
import { mirrorStructurePoints, mirrorStructurePointsAcrossLine } from './structure.js'

function mirrorPointVertical(p: Point2D, axisX: number): Point2D {
  return { x: 2 * axisX - p.x, y: p.y }
}

/** 点关于无限直线的镜像 */
export function reflectPointAcrossLine(p: Point2D, lineStart: Point2D, lineEnd: Point2D): Point2D {
  const dx = lineEnd.x - lineStart.x
  const dy = lineEnd.y - lineStart.y
  const lenSq = dx * dx + dy * dy
  if (lenSq < 1e-12) return { ...p }
  const t = ((p.x - lineStart.x) * dx + (p.y - lineStart.y) * dy) / lenSq
  const projX = lineStart.x + t * dx
  const projY = lineStart.y + t * dy
  return { x: 2 * projX - p.x, y: 2 * projY - p.y }
}

function mirrorPathVertexVertical(v: PathVertex, axisX: number): PathVertex {
  const next: PathVertex = {
    ...cloneVertex(v),
    x: mirrorPointVertical(v, axisX).x,
    y: v.y,
  }
  if (v.handleIn) next.handleIn = mirrorPointVertical(v.handleIn, axisX)
  if (v.handleOut) next.handleOut = mirrorPointVertical(v.handleOut, axisX)
  if (v.arcBulge !== undefined) next.arcBulge = -v.arcBulge
  return next
}

function mirrorPathVertexWithReflect(
  v: PathVertex,
  reflect: (p: Point2D) => Point2D,
): PathVertex {
  const reflected = reflect(v)
  const next: PathVertex = {
    ...cloneVertex(v),
    x: reflected.x,
    y: reflected.y,
  }
  if (v.handleIn) next.handleIn = reflect(v.handleIn)
  if (v.handleOut) next.handleOut = reflect(v.handleOut)
  if (v.arcBulge !== undefined) next.arcBulge = -v.arcBulge
  return next
}

function reverseSwapHandles(vertices: PathVertex[]): PathVertex[] {
  return vertices.map((v, i) => {
    const previous = vertices[(i - 1 + vertices.length) % vertices.length]!
    const next = { ...v }
    delete next.handleIn
    delete next.handleOut
    delete next.arcBulge
    next.outgoing = previous.outgoing
    if (v.handleOut) next.handleIn = v.handleOut
    if (previous.outgoing === 'quadratic') {
      if (previous.handleOut) next.handleOut = previous.handleOut
    } else if (v.handleIn) next.handleOut = v.handleIn
    if (previous.arcBulge !== undefined) next.arcBulge = -previous.arcBulge
    return next
  }).reverse()
}

function mirrorVerticesVertical(vertices: PathVertex[], axisX: number): PathVertex[] {
  return reverseSwapHandles(vertices.map((v) => mirrorPathVertexVertical(v, axisX)))
}

function mirrorVerticesAcrossLine(
  vertices: PathVertex[],
  lineStart: Point2D,
  lineEnd: Point2D,
): PathVertex[] {
  const reflect = (p: Point2D) => reflectPointAcrossLine(p, lineStart, lineEnd)
  return reverseSwapHandles(vertices.map((v) => mirrorPathVertexWithReflect(v, reflect)))
}

/** 沿竖直轴 X=axisX 镜像裁片（顶点顺序反转以保持逆时针） */
export function mirrorPatternPieceVertices(
  vertices: PathVertex[],
  axisX: number,
): PathVertex[] {
  return mirrorVerticesVertical(vertices, axisX)
}

export interface MirrorPatternPieceOptions {
  idSuffix?: string
  nameSuffix?: string
  newId?: string
  newName?: string
}

function remapStructurePointIds(
  vertices: PathVertex[],
  idMap: Map<string, string>,
  idSuffix: string,
): PathVertex[] {
  return vertices.map((v) => {
    if (!v.structurePointId) return v
    const mapped = idMap.get(v.structurePointId) ?? `${v.structurePointId}${idSuffix}`
    return { ...v, structurePointId: mapped }
  })
}

function buildIdMap(piece: PatternPiece, idSuffix: string): Map<string, string> {
  return new Map(piece.structurePoints?.map((sp) => [sp.id, `${sp.id}${idSuffix}`]) ?? [])
}

function grainAngleAfterLineMirror(
  grainAngle: number | undefined,
  lineStart: Point2D,
  lineEnd: Point2D,
): number | undefined {
  if (grainAngle === undefined) return undefined
  const lineAngleDeg =
    (Math.atan2(lineEnd.y - lineStart.y, lineEnd.x - lineStart.x) * 180) / Math.PI
  return normalizeGrainAngleDeg(2 * lineAngleDeg - grainAngle)
}

/** 镜像整片裁片（含结构点、布纹角），沿竖直轴 X=axisX */
export function mirrorPatternPiece(
  piece: PatternPiece,
  axisX: number,
  options?: MirrorPatternPieceOptions,
): PatternPiece {
  const idSuffix = options?.idSuffix ?? '-m'
  const vertices = mirrorVerticesVertical(piece.vertices, axisX)
  const idMap = buildIdMap(piece, idSuffix)

  const structurePoints = piece.structurePoints
    ? mirrorStructurePoints(piece.structurePoints, axisX, idSuffix)
    : undefined

  return {
    ...piece,
    edgeSeamAllowances: piece.edgeSeamAllowances?.map(edge => ({
      ...edge, edgeIndex: (piece.vertices.length - 2 - edge.edgeIndex + piece.vertices.length) % piece.vertices.length,
    })),
    id: options?.newId ?? `${piece.id}${idSuffix}`,
    name: options?.newName ?? `${piece.name}${options?.nameSuffix ?? ' (镜)'}`,
    vertices: remapStructurePointIds(vertices, idMap, idSuffix),
    ...(structurePoints ? { structurePoints } : {}),
    ...(piece.grainAngle !== undefined ? { grainAngle: -piece.grainAngle } : {}),
  }
}

/** 沿任意直线镜像裁片（AAMA L6 对称轴） */
export function mirrorPatternPieceAcrossLine(
  piece: PatternPiece,
  lineStart: Point2D,
  lineEnd: Point2D,
  options?: MirrorPatternPieceOptions,
): PatternPiece {
  const idSuffix = options?.idSuffix ?? '-m'
  const vertices = mirrorVerticesAcrossLine(piece.vertices, lineStart, lineEnd)
  const idMap = buildIdMap(piece, idSuffix)

  const structurePoints = piece.structurePoints
    ? mirrorStructurePointsAcrossLine(piece.structurePoints, lineStart, lineEnd, idSuffix)
    : undefined

  return {
    ...piece,
    edgeSeamAllowances: piece.edgeSeamAllowances?.map(edge => ({
      ...edge, edgeIndex: (piece.vertices.length - 2 - edge.edgeIndex + piece.vertices.length) % piece.vertices.length,
    })),
    id: options?.newId ?? `${piece.id}${idSuffix}`,
    name: options?.newName ?? `${piece.name}${options?.nameSuffix ?? ' (镜)'}`,
    vertices: remapStructurePointIds(vertices, idMap, idSuffix),
    ...(structurePoints ? { structurePoints } : {}),
    grainAngle: grainAngleAfterLineMirror(piece.grainAngle, lineStart, lineEnd),
  }
}

function boxesOverlap(
  a: { minX: number; minY: number; maxX: number; maxY: number },
  b: { minX: number; minY: number; maxX: number; maxY: number },
): boolean {
  return !(a.maxX < b.minX || b.maxX < a.minX || a.maxY < b.minY || b.maxY < a.minY)
}

/**
 * 对称轴镜像后裁片已在轴另一侧；仅当与原片重叠时，沿「原片中心→镜像片中心」微移 gap。
 * （不再沿法向做错误的大偏移，避免镜像片被拽回对称轴上。）
 */
export function separateMirroredPieceIfOverlapping(
  original: PatternPiece,
  mirrored: PatternPiece,
  gap = 2,
): PatternPiece {
  const bbOrig = boundingBox(flattenVertices(original.vertices))
  const bbMir = boundingBox(flattenVertices(mirrored.vertices))
  if (!boxesOverlap(bbOrig, bbMir)) return mirrored

  const origC = centroid(flattenVertices(original.vertices))
  const mirC = centroid(flattenVertices(mirrored.vertices))
  let dx = mirC.x - origC.x
  let dy = mirC.y - origC.y
  const len = Math.hypot(dx, dy)
  if (len < 1e-9) return mirrored
  dx = (dx / len) * gap
  dy = (dy / len) * gap

  return {
    ...mirrored,
    vertices: translateVertices(mirrored.vertices, dx, dy),
    ...(mirrored.structurePoints
      ? {
          structurePoints: mirrored.structurePoints.map((sp) => ({
            ...sp,
            x: sp.x + dx,
            y: sp.y + dy,
          })),
        }
      : {}),
  }
}
