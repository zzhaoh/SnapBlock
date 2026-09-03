import { describe, expect, it } from 'vitest'
import {
  convertDraftEntitiesToPieces,
  createLineEntity,
  createPolylineEntity,
  DEFAULT_LAYER_IDS,
  draftEntityToPatternPiece,
  draftToPieceFailureMessage,
  tryJoinDraftEntitiesToClosedPath,
} from '../index.js'

describe('draftEntityToPatternPiece', () => {
  it('converts closed rectangle polyline to piece', () => {
    const rect = createPolylineEntity(
      [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 5 },
        { x: 0, y: 5 },
      ],
      true,
      DEFAULT_LAYER_IDS.construction,
    )
    const result = draftEntityToPatternPiece(rect, { name: '测试矩形' })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.piece.name).toBe('测试矩形')
    expect(result.piece.vertices).toHaveLength(4)
  })

  it('rejects open line', () => {
    const line = createLineEntity({ x: 0, y: 0 }, { x: 10, y: 0 }, DEFAULT_LAYER_IDS.construction)
    const result = draftEntityToPatternPiece(line)
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.reason).toBe('line-not-closed')
  })
})

describe('tryJoinDraftEntitiesToClosedPath', () => {
  it('joins four lines into a rectangle loop', () => {
    const lines = [
      createLineEntity({ x: 0, y: 0 }, { x: 10, y: 0 }, DEFAULT_LAYER_IDS.construction),
      createLineEntity({ x: 10, y: 0 }, { x: 10, y: 8 }, DEFAULT_LAYER_IDS.construction),
      createLineEntity({ x: 10, y: 8 }, { x: 0, y: 8 }, DEFAULT_LAYER_IDS.construction),
      createLineEntity({ x: 0, y: 8 }, { x: 0, y: 0 }, DEFAULT_LAYER_IDS.construction),
    ]
    const joined = tryJoinDraftEntitiesToClosedPath(lines)
    expect('vertices' in joined).toBe(true)
    if (!('vertices' in joined)) return
    expect(joined.vertices.length).toBe(4)
  })

  it('reports error when endpoints are not aligned', () => {
    const lines = [
      createLineEntity({ x: 0, y: 0 }, { x: 10, y: 0 }, DEFAULT_LAYER_IDS.construction),
      createLineEntity({ x: 10, y: 1 }, { x: 10, y: 8 }, DEFAULT_LAYER_IDS.construction),
    ]
    const joined = tryJoinDraftEntitiesToClosedPath(lines)
    expect('error' in joined).toBe(true)
  })
})

describe('convertDraftEntitiesToPieces', () => {
  it('converts joined lines as one piece', () => {
    const lines = [
      createLineEntity({ x: 0, y: 0 }, { x: 10, y: 0 }, DEFAULT_LAYER_IDS.construction),
      createLineEntity({ x: 10, y: 0 }, { x: 10, y: 8 }, DEFAULT_LAYER_IDS.construction),
      createLineEntity({ x: 10, y: 8 }, { x: 0, y: 8 }, DEFAULT_LAYER_IDS.construction),
      createLineEntity({ x: 0, y: 8 }, { x: 0, y: 0 }, DEFAULT_LAYER_IDS.construction),
    ]
    const batch = convertDraftEntitiesToPieces(lines)
    expect(batch.pieces).toHaveLength(1)
    expect(batch.convertedEntityIds).toHaveLength(4)
    expect(batch.skipped).toHaveLength(0)
  })

  it('returns join failure message for misaligned selection', () => {
    const lines = [
      createLineEntity({ x: 0, y: 0 }, { x: 10, y: 0 }, DEFAULT_LAYER_IDS.construction),
      createLineEntity({ x: 0, y: 5 }, { x: 10, y: 5 }, DEFAULT_LAYER_IDS.construction),
    ]
    const batch = convertDraftEntitiesToPieces(lines)
    expect(batch.pieces).toHaveLength(0)
    expect(batch.skipped.length).toBeGreaterThan(0)
    expect(draftToPieceFailureMessage(batch.skipped[0]!.reason, batch.skipped[0]!.message)).toMatch(
      /端点|闭合/,
    )
  })
})
