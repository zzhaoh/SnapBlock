import type { PatternPiece } from '../types.js'

/** 净样 / 毛样 / 双线显示 */
export type SeamLineView = 'both' | 'net' | 'cut'

/** 解析每条边的缝份宽度（cm），缺省使用 defaultCm */
export function resolveEdgeAllowances(
  piece: PatternPiece,
  defaultCm: number,
): number[] {
  const n = piece.vertices.length
  const values = new Array<number>(n).fill(defaultCm)
  for (const entry of piece.edgeSeamAllowances ?? []) {
    if (entry.edgeIndex >= 0 && entry.edgeIndex < n) {
      values[entry.edgeIndex] = entry.valueCm
    }
  }
  if (piece.defaultSeamAllowance !== undefined) {
    for (let i = 0; i < n; i++) {
      const override = piece.edgeSeamAllowances?.find((e) => e.edgeIndex === i)
      if (!override) values[i] = piece.defaultSeamAllowance
    }
  }
  return values
}

/** 设置或清除单边缝份 */
export function setEdgeSeamAllowance(
  piece: PatternPiece,
  edgeIndex: number,
  valueCm: number,
  defaultCm: number,
): PatternPiece {
  const n = piece.vertices.length
  if (edgeIndex < 0 || edgeIndex >= n) return piece

  const list = [...(piece.edgeSeamAllowances ?? [])]
  const idx = list.findIndex((e) => e.edgeIndex === edgeIndex)
  const trimmed = Math.max(0, valueCm)

  if (Math.abs(trimmed - defaultCm) < 1e-6) {
    if (idx >= 0) list.splice(idx, 1)
  } else if (idx >= 0) {
    list[idx] = { edgeIndex, valueCm: trimmed }
  } else {
    list.push({ edgeIndex, valueCm: trimmed })
  }

  list.sort((a, b) => a.edgeIndex - b.edgeIndex)
  return {
    ...piece,
    edgeSeamAllowances: list.length > 0 ? list : undefined,
  }
}

export function getEdgeSeamAllowance(
  piece: PatternPiece,
  edgeIndex: number,
  defaultCm: number,
): number {
  return resolveEdgeAllowances(piece, defaultCm)[edgeIndex] ?? defaultCm
}
