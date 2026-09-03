import { describe, expect, it } from 'vitest'
import {
  createLineEntity,
  DEFAULT_LAYER_IDS,
  draftEntityToPath,
  findOpenEdgeInsertPoint,
  insertDraftPathVertex,
  setDraftPathEdgeMode,
  updateDraftEntityPath,
} from '../index.js'

describe('draft-path', () => {
  it('converts line entity to open path', () => {
    const line = createLineEntity({ x: 0, y: 0 }, { x: 10, y: 0 }, DEFAULT_LAYER_IDS.construction)
    const path = draftEntityToPath(line)
    expect(path?.closed).toBe(false)
    expect(path?.vertices).toHaveLength(2)
  })

  it('inserts vertex on open line', () => {
    const line = createLineEntity({ x: 0, y: 0 }, { x: 10, y: 0 }, DEFAULT_LAYER_IDS.construction)
    const updated = insertDraftPathVertex(line, 0, { x: 5, y: 0 })
    expect(updated?.type).toBe('polyline')
    if (updated?.type === 'polyline') {
      expect(updated.vertices).toHaveLength(3)
      expect(updated.closed).toBe(false)
    }
  })

  it('finds insert point on two-vertex line', () => {
    const vertices = [
      { x: 0, y: 0, outgoing: 'line' as const },
      { x: 10, y: 0, outgoing: 'line' as const },
    ]
    const hit = findOpenEdgeInsertPoint(5, 0, vertices)
    expect(hit?.edgeIndex).toBe(0)
    expect(hit?.vertexIndex).toBe(1)
  })

  it('applies cubic mode on draft line edge', () => {
    const line = createLineEntity({ x: 0, y: 0 }, { x: 10, y: 0 }, DEFAULT_LAYER_IDS.construction)
    const curved = setDraftPathEdgeMode(line, 0, 'cubic')
    const path = draftEntityToPath(curved!)
    expect(path?.vertices[0]?.handleOut).toBeDefined()
  })

  it('round-trips line without curves', () => {
    const line = createLineEntity({ x: 1, y: 2 }, { x: 8, y: 2 }, DEFAULT_LAYER_IDS.construction)
    const path = draftEntityToPath(line)!
    const restored = updateDraftEntityPath(line, path.vertices, path.closed)
    expect(restored.type).toBe('line')
    if (restored.type === 'line') {
      expect(restored.start.x).toBeCloseTo(1)
      expect(restored.end.x).toBeCloseTo(8)
    }
  })
})
