import type { PatternPiece, Point2D } from '../types.js'
import { buildPathData, flattenVertices } from '../geometry/path.js'
import { resolveEdgeAllowances } from '../seams/allowance.js'
import { offsetPieceSeamOutline } from '../seams/offset-path.js'
import type { SeamLineView } from '../seams/allowance.js'
import type { CadDocument } from './document.js'
import { buildPieceRenderDataFromDocument } from './adapters/pattern.js'
import type { RenderLayer } from './types.js'

export type { SeamLineView }

export interface PatternViewportOptions {
  seamAllowance: number
  showSeamAllowance: boolean
  showGrain?: boolean
  /** 净样 / 毛样 / 双线显示（AAMA L14 / L1） */
  seamLineView?: SeamLineView
}
/** 画布裁片视图（净样 / 毛样 path + 元数据） */
export interface PatternPieceView extends PatternPiece {
  pathData: string
  seamPathData: string
  flatPoints: Point2D[]
  entityId?: string
}

function seamPathFromFlat(flat: Point2D[]): string {
  if (flat.length === 0) return ''
  let d = `M ${flat[0]!.x} ${flat[0]!.y}`
  for (let i = 1; i < flat.length; i++) {
    d += ` L ${flat[i]!.x} ${flat[i]!.y}`
  }
  return `${d} Z`
}

function buildSeamMaps(
  pieces: PatternPiece[],
  options: PatternViewportOptions,
): { seamOutlines: Map<string, Point2D[]>; flatPointsMap: Map<string, Point2D[]> } {
  const seamOutlines = new Map<string, Point2D[]>()
  const flatPointsMap = new Map<string, Point2D[]>()

  for (const piece of pieces) {
    const flat = flattenVertices(piece.vertices)
    flatPointsMap.set(piece.id, flat)

    if (!options.showSeamAllowance) {
      seamOutlines.set(piece.id, flat)
      continue
    }

    const defaultCm = piece.defaultSeamAllowance ?? options.seamAllowance
    const edgeAllowances = resolveEdgeAllowances(piece, defaultCm)
    const outline = offsetPieceSeamOutline(piece.vertices, edgeAllowances)
    seamOutlines.set(piece.id, outline.length >= 3 ? outline : flat)
  }

  return { seamOutlines, flatPointsMap }
}
/** 从 CAD 文档 + 裁片构建画布视图（W1.5 统一渲染数据入口） */
export function buildPatternPieceViews(
  doc: CadDocument,
  pieces: PatternPiece[],
  options: PatternViewportOptions,
): PatternPieceView[] {
  const { seamOutlines, flatPointsMap } = buildSeamMaps(pieces, options)
  const renderRows = buildPieceRenderDataFromDocument(doc, seamOutlines, flatPointsMap)
  const renderById = new Map(renderRows.map((row) => [row.id, row]))

  return pieces.map((piece) => {
    const row = renderById.get(piece.id)
    const flat = flatPointsMap.get(piece.id) ?? []
    // 净样线必须用 piece.vertices（含贝塞尔/样条元数据）；CAD 实体仅支持 line/arc bulge
    return {
      ...piece,
      pathData: buildPathData(piece.vertices),
      seamPathData: row?.seamPathData ?? seamPathFromFlat(flat),
      flatPoints: flat.length > 0 ? flat : (row?.flatPoints ?? flat),
      entityId: row?.entityId,
    }
  })
}

export interface PatternRenderBundle {
  pieceViews: PatternPieceView[]
  layers: RenderLayer[]
}

/** 裁片视图 + CadEngine.render 图层（供 Konva 消费） */
export function buildPatternRenderBundle(
  doc: CadDocument,
  pieces: PatternPiece[],
  options: PatternViewportOptions,
  render: (seamOutlines: Map<string, Point2D[]>) => RenderLayer[],
): PatternRenderBundle {
  const { seamOutlines } = buildSeamMaps(pieces, options)
  return {
    pieceViews: buildPatternPieceViews(doc, pieces, options),
    layers: render(seamOutlines),
  }
}
