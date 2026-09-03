import type { PathVertex, PatternPiece, Point2D, StructurePoint } from '../types.js'
import { cloneVertex } from '../geometry/path.js'

export function structurePoint(
  id: string,
  label: string,
  x: number,
  y: number,
  extra?: Partial<Pick<StructurePoint, 'locked' | 'formulaId'>>,
): StructurePoint {
  return { id, label, x, y, ...extra }
}

export function vertexAt(
  point: Point2D,
  structurePointId?: string,
  extra?: Partial<PathVertex>,
): PathVertex {
  return {
    x: point.x,
    y: point.y,
    ...(structurePointId ? { structurePointId } : {}),
    ...extra,
  }
}

export function findStructurePoint(
  points: StructurePoint[] | undefined,
  id: string,
): StructurePoint | undefined {
  return points?.find((p) => p.id === id)
}

/** 用结构点坐标刷新绑定顶点（跳过 locked 结构点对应的已锁定逻辑由调用方决定） */
export function syncVerticesFromStructurePoints(
  vertices: PathVertex[],
  structurePoints: StructurePoint[],
  options?: { skipLocked?: boolean },
): PathVertex[] {
  const map = new Map(structurePoints.map((p) => [p.id, p]))
  return vertices.map((v) => {
    if (!v.structurePointId) return cloneVertex(v)
    const sp = map.get(v.structurePointId)
    if (!sp) return cloneVertex(v)
    if (options?.skipLocked && sp.locked) return cloneVertex(v)
    const dx = sp.x - v.x
    const dy = sp.y - v.y
    return {
      ...cloneVertex(v),
      x: sp.x,
      y: sp.y,
      ...(v.handleIn ? { handleIn: { x: v.handleIn.x + dx, y: v.handleIn.y + dy } } : {}),
      ...(v.handleOut ? { handleOut: { x: v.handleOut.x + dx, y: v.handleOut.y + dy } } : {}),
    }
  })
}

/** 从顶点回写未锁定结构点坐标 */
export function syncStructurePointsFromVertices(
  structurePoints: StructurePoint[],
  vertices: PathVertex[],
): StructurePoint[] {
  const byId = new Map<string, PathVertex>()
  for (const v of vertices) {
    if (v.structurePointId) byId.set(v.structurePointId, v)
  }
  return structurePoints.map((sp) => {
    if (sp.locked) return { ...sp }
    const v = byId.get(sp.id)
    if (!v) return { ...sp }
    return { ...sp, x: v.x, y: v.y }
  })
}

export function bindVertexToStructurePoint(
  vertices: PathVertex[],
  vertexIndex: number,
  structurePointId: string,
): PathVertex[] {
  return vertices.map((v, i) =>
    i === vertexIndex ? { ...cloneVertex(v), structurePointId } : cloneVertex(v),
  )
}

/** 沿 X=axisX 镜像结构点（生成对侧点表，id 加后缀） */
export function mirrorStructurePoints(
  points: StructurePoint[],
  axisX = 0,
  idSuffix = '-m',
): StructurePoint[] {
  return points.map((p) => ({
    ...p,
    id: `${p.id}${idSuffix}`,
    label: `${p.label}′`,
    x: 2 * axisX - p.x,
  }))
}

/** 沿任意直线镜像结构点 */
export function mirrorStructurePointsAcrossLine(
  points: StructurePoint[],
  lineStart: Point2D,
  lineEnd: Point2D,
  idSuffix = '-m',
): StructurePoint[] {
  return points.map((p) => {
    const dx = lineEnd.x - lineStart.x
    const dy = lineEnd.y - lineStart.y
    const lenSq = dx * dx + dy * dy
    let x = p.x
    let y = p.y
    if (lenSq >= 1e-12) {
      const t = ((p.x - lineStart.x) * dx + (p.y - lineStart.y) * dy) / lenSq
      const projX = lineStart.x + t * dx
      const projY = lineStart.y + t * dy
      x = 2 * projX - p.x
      y = 2 * projY - p.y
    }
    return {
      ...p,
      id: `${p.id}${idSuffix}`,
      label: `${p.label}′`,
      x,
      y,
    }
  })
}

/** 将裁片顶点升级为命名结构点（自定义裁片可用） */
export function promoteVertexToStructurePoint(
  piece: PatternPiece,
  vertexIndex: number,
  label: string,
  options?: { id?: string },
): PatternPiece {
  const vertex = piece.vertices[vertexIndex]
  if (!vertex) return piece
  if (vertex.structurePointId) return piece

  const trimmed = label.trim()
  if (!trimmed) return piece

  const spId = options?.id ?? `sp-${piece.id}-${vertexIndex}-${Date.now()}`
  const structurePoints = [
    ...(piece.structurePoints ?? []),
    structurePoint(spId, trimmed, vertex.x, vertex.y),
  ]
  const vertices = bindVertexToStructurePoint(piece.vertices, vertexIndex, spId)

  return { ...piece, structurePoints, vertices }
}
