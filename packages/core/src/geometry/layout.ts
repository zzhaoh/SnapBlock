import type { Point2D, PatternPiece } from '../types.js'
import { flattenVertices, translateVertices } from './path.js'
import { boundingBox } from './point.js'
export interface PieceLayout {
  pieceId: string
  offsetX: number
  offsetY: number
}

/** 将多片裁片从左到右自动排版（画布坐标，cm） */
export function autoLayoutPieces(pieces: PatternPiece[], gap = 20): PieceLayout[] {
  let cursorX = 0

  return pieces.map((piece) => {
    const bb = boundingBox(flattenVertices(piece.vertices))
    const layout: PieceLayout = {
      pieceId: piece.id,
      offsetX: cursorX - bb.minX,
      offsetY: -bb.minY,
    }
    cursorX += bb.width + gap
    return layout
  })
}

/** 将 block 局部坐标转为画布世界坐标 */
export function piecesToWorldSpace(
  pieces: PatternPiece[],
  layouts: PieceLayout[],
): PatternPiece[] {
  return pieces.map((piece, i) => {
    const layout = layouts[i]!
    const dx = layout.offsetX
    const dy = layout.offsetY
    return {
      ...piece,
      vertices: translateVertices(piece.vertices, dx, dy),
      ...(piece.structurePoints
        ? {
            structurePoints: piece.structurePoints.map((sp) => ({
              ...sp,
              x: sp.x + dx,
              y: sp.y + dy,
            })),
          }
        : {}),
    }
  })
}

/** 平移多边形所有顶点 */
export function translatePoints(points: Point2D[], dx: number, dy: number): Point2D[] {
  return points.map((p) => ({ x: p.x + dx, y: p.y + dy }))
}

/** 画布坐标 → 裁片局部坐标 */
export function canvasToLocal(
  canvasX: number,
  canvasY: number,
  layout: PieceLayout,
): Point2D {
  return {
    x: canvasX - layout.offsetX,
    y: canvasY - layout.offsetY,
  }
}

/** 裁片局部坐标 → 画布坐标 */
export function localToCanvas(
  localX: number,
  localY: number,
  layout: PieceLayout,
): Point2D {
  return {
    x: localX + layout.offsetX,
    y: localY + layout.offsetY,
  }
}
