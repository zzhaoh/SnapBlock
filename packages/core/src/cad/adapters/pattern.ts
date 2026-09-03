import type { PathVertex, PatternPiece, Point2D } from '../../types.js'
import { cloneVertices, moveVertex } from '../../geometry/path.js'
import { createDocumentSnapshotCommand } from '../commands.js'
import type { CadCommand } from '../commands.js'
import {
  createDocument,
  docAddEntities,
  docFindPatternPiece,
  docReplaceEntity,
  type CadDocument,
} from '../document.js'
import { cloneEntities, cloneEntity, createPatternPieceEntity } from '../entity.js'
import { polylineVerticesToPath } from '../render.js'
import { DEFAULT_LAYER_IDS } from '../types.js'
import type { PatternPieceEntity, PolylineVertex, CadEntity } from '../types.js'

/** PatternPiece ↔ CAD 文档适配器 */

export function pathVertexToPolylineVertex(v: PathVertex): PolylineVertex {
  return {
    x: v.x,
    y: v.y,
    ...(v.outgoing === 'arc' && v.arcBulge !== undefined ? { bulge: v.arcBulge } : {}),
  }
}

export function polylineVertexToPathVertex(v: PolylineVertex, next?: PolylineVertex): PathVertex {
  const result: PathVertex = { x: v.x, y: v.y }
  if (Math.abs(v.bulge ?? 0) > 1e-9) {
    result.outgoing = 'arc'
    result.arcBulge = v.bulge
  } else if (next) {
    result.outgoing = 'line'
  }
  return result
}

export function patternPieceToEntity(
  piece: PatternPiece,
  layerId = DEFAULT_LAYER_IDS.net,
): PatternPieceEntity {
  return createPatternPieceEntity(
    piece.id,
    piece.name,
    piece.vertices.map(pathVertexToPolylineVertex),
    layerId,
    {
      grainAngle: piece.grainAngle,
      structurePointIds: piece.structurePoints?.map((sp) => sp.id),
    },
  )
}

export function entityToPatternPiece(entity: PatternPieceEntity, original?: PatternPiece): PatternPiece {
  const vertices: PathVertex[] = entity.vertices.map((v, i) => {
    const next = entity.vertices[(i + 1) % entity.vertices.length]
    const pv = polylineVertexToPathVertex(v, next)

    const origVertex = original?.vertices[i]
    if (origVertex) {
      const merged: PathVertex = {
        ...pv,
        ...(origVertex.structurePointId ? { structurePointId: origVertex.structurePointId } : {}),
      }
      if (origVertex.outgoing === 'arc' && origVertex.arcBulge !== undefined) {
        merged.outgoing = 'arc'
        merged.arcBulge = origVertex.arcBulge
      } else if (origVertex.outgoing && origVertex.outgoing !== 'line') {
        merged.outgoing = origVertex.outgoing
      }
      // handleIn 在边的终点顶点上，其 outgoing 可能仍是 line，须独立保留
      if (origVertex.handleIn) merged.handleIn = { ...origVertex.handleIn }
      if (origVertex.handleOut) merged.handleOut = { ...origVertex.handleOut }
      return merged
    }
    return pv
  })

  return {
    id: entity.pieceId,
    name: entity.name,
    vertices,
    ...(original?.structurePoints ? { structurePoints: original.structurePoints.map((sp) => ({ ...sp })) } : {}),
    ...(entity.grainAngle !== undefined ? { grainAngle: entity.grainAngle } : {}),
    ...(original?.edgeSeamAllowances
      ? { edgeSeamAllowances: original.edgeSeamAllowances.map((e) => ({ ...e })) }
      : {}),
    ...(original?.defaultSeamAllowance !== undefined
      ? { defaultSeamAllowance: original.defaultSeamAllowance }
      : {}),
  }
}

/** 从文档提取非裁片实体（手动画线/图形） */
export function extractDraftEntities(doc: CadDocument): CadEntity[] {
  const result: CadEntity[] = []
  for (const id of doc.container.order) {
    const ent = doc.container.entities.get(id)
    if (ent && ent.type !== 'patternPiece') result.push(cloneEntity(ent))
  }
  return result
}

/** 裁片 + 草稿实体构建完整文档 */
export function buildDocumentFromPiecesAndDrafts(
  pieces: PatternPiece[],
  drafts: CadEntity[],
  docName = 'Pattern',
): CadDocument {
  let doc = patternPiecesToDocument(clonePatternPieces(pieces), docName)
  if (drafts.length > 0) doc = docAddEntities(doc, cloneEntities(drafts))
  return doc
}

/** 从 PatternPiece[] 构建 CAD 文档 */
export function patternPiecesToDocument(
  pieces: PatternPiece[],
  docName = 'Pattern',
): CadDocument {
  let doc = createDocument(docName)
  const entities = pieces.map((p) => patternPieceToEntity(p))
  doc = docAddEntities(doc, entities)
  return doc
}

/** 从 CAD 文档提取 PatternPiece[]（保留原始 structurePoints 等元数据） */
export function documentToPatternPieces(
  doc: CadDocument,
  originals: PatternPiece[] = [],
): PatternPiece[] {
  const originalMap = new Map(originals.map((p) => [p.id, p]))
  const result: PatternPiece[] = []

  for (const entity of doc.container.order) {
    const ent = doc.container.entities.get(entity)
    if (!ent || ent.type !== 'patternPiece') continue
    result.push(entityToPatternPiece(ent, originalMap.get(ent.pieceId)))
  }
  return result
}

/** 同步单个裁片顶点到文档实体 */
export function syncPieceToDocument(
  doc: CadDocument,
  piece: PatternPiece,
): CadDocument {
  const existing = docFindPatternPiece(doc, piece.id)
  if (!existing || existing.type !== 'patternPiece') {
    return docAddEntities(doc, [patternPieceToEntity(piece)])
  }

  const updated: PatternPieceEntity = {
    ...existing,
    name: piece.name,
    vertices: piece.vertices.map(pathVertexToPolylineVertex),
    grainAngle: piece.grainAngle,
    structurePointIds: piece.structurePoints?.map((sp) => sp.id),
  }
  return docReplaceEntity(doc, updated)
}

/** 从文档实体读取顶点并应用到 PatternPiece */
export function applyEntityVerticesToPiece(
  piece: PatternPiece,
  entity: PatternPieceEntity,
): PatternPiece {
  return entityToPatternPiece(entity, piece)
}

/** 移动文档内裁片顶点（用于画布拖拽） */
export function movePatternPieceVertexInDocument(
  doc: CadDocument,
  pieceId: string,
  vertexIndex: number,
  x: number,
  y: number,
): CadDocument {
  const entity = docFindPatternPiece(doc, pieceId)
  if (!entity || entity.type !== 'patternPiece') return doc

  const pathVertices = entity.vertices.map((v, i) => {
    const base = polylineVertexToPathVertex(v, entity.vertices[(i + 1) % entity.vertices.length])
    return base
  })

  const moved = moveVertex(pathVertices, vertexIndex, x, y)
  const updated: PatternPieceEntity = {
    ...entity,
    vertices: moved.map(pathVertexToPolylineVertex),
  }
  return docReplaceEntity(doc, updated)
}

/** 获取裁片 SVG path（净样线） */
export function pieceEntityPathData(entity: PatternPieceEntity): string {
  return polylineVerticesToPath(entity.vertices, entity.closed)
}

/** 批量同步 pieces → document */
export function syncPiecesToDocument(
  doc: CadDocument,
  pieces: PatternPiece[],
): CadDocument {
  let next = doc
  for (const piece of pieces) {
    next = syncPieceToDocument(next, piece)
  }
  return next
}

/** 克隆 pieces 并保留曲线细节（通过 original 回写 bezier/spline） */
export function documentPiecesWithCurvePreservation(
  doc: CadDocument,
  originals: PatternPiece[],
): PatternPiece[] {
  return documentToPatternPieces(doc, originals)
}

export function clonePatternPieces(pieces: PatternPiece[]): PatternPiece[] {
  return pieces.map((p) => ({
    ...p,
    vertices: cloneVertices(p.vertices),
    ...(p.structurePoints
      ? { structurePoints: p.structurePoints.map((sp) => ({ ...sp })) }
      : {}),
    ...(p.edgeSeamAllowances
      ? { edgeSeamAllowances: p.edgeSeamAllowances.map((e) => ({ ...e })) }
      : {}),
  }))
}

/** 批量替换全部裁片（CadEngine undo 命令）；附带完整 PatternPiece 快照以保留贝塞尔元数据 */
export interface ReplaceAllPiecesCommand extends CadCommand {
  kind: 'replaceAllPieces'
  beforePieces: PatternPiece[]
  afterPieces: PatternPiece[]
  beforeDrafts: CadEntity[]
  afterDrafts: CadEntity[]
}

export function isReplaceAllPiecesCommand(cmd: CadCommand): cmd is ReplaceAllPiecesCommand {
  return (cmd as ReplaceAllPiecesCommand).kind === 'replaceAllPieces'
}

export function createReplaceAllPiecesCommand(
  before: PatternPiece[],
  after: PatternPiece[],
  beforeDrafts: CadEntity[] = [],
  afterDrafts: CadEntity[] = beforeDrafts,
  docName = 'Pattern',
): ReplaceAllPiecesCommand {
  const beforeDoc = buildDocumentFromPiecesAndDrafts(before, beforeDrafts, docName)
  const afterDoc = buildDocumentFromPiecesAndDrafts(after, afterDrafts, docName)
  const snapshot = createDocumentSnapshotCommand(beforeDoc.container, afterDoc.container)
  return {
    kind: 'replaceAllPieces',
    name: snapshot.name,
    beforePieces: clonePatternPieces(before),
    afterPieces: clonePatternPieces(after),
    beforeDrafts: cloneEntities(beforeDrafts),
    afterDrafts: cloneEntities(afterDrafts),
    execute: snapshot.execute.bind(snapshot),
    undo: snapshot.undo.bind(snapshot),
  }
}

/** 构建 seam outline map 供 renderDocument 使用 */
export function buildSeamOutlineMap(
  seamOutlines: Map<string, Point2D[]>,
): Map<string, Point2D[]> {
  return seamOutlines
}

export interface PieceRenderData {
  id: string
  name: string
  pathData: string
  seamPathData: string
  flatPoints: Point2D[]
  entityId: string
}

/** 从 document + seam 数据生成画布渲染包（兼容现有 piecesWithSeam） */
export function buildPieceRenderDataFromDocument(
  doc: CadDocument,
  seamOutlines: Map<string, Point2D[]>,
  flatPointsMap: Map<string, Point2D[]>,
): PieceRenderData[] {
  const result: PieceRenderData[] = []

  for (const id of doc.container.order) {
    const ent = doc.container.entities.get(id)
    if (!ent || ent.type !== 'patternPiece') continue

    const seam = seamOutlines.get(ent.pieceId) ?? []
    let seamPathData = ''
    if (seam.length >= 3) {
      seamPathData = `M ${seam[0]!.x} ${seam[0]!.y}`
      for (let i = 1; i < seam.length; i++) {
        seamPathData += ` L ${seam[i]!.x} ${seam[i]!.y}`
      }
      seamPathData += ' Z'
    }

    result.push({
      id: ent.pieceId,
      name: ent.name,
      pathData: pieceEntityPathData(ent),
      seamPathData,
      flatPoints: flatPointsMap.get(ent.pieceId) ?? ent.vertices.map((v) => ({ x: v.x, y: v.y })),
      entityId: ent.id,
    })
  }

  return result
}
