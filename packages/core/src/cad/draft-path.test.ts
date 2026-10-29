import { describe, expect, it } from 'vitest'
import {
  createLineEntity,
  createPolylineEntity,
  pathEdgePointAt,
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

  it('preserves open spline geometry and round-trips its cubic controls after insertion', () => {
    const entity = createPolylineEntity([
      { x: 0, y: 0, outgoing: 'spline' }, { x: 10, y: 0, outgoing: 'spline' },
      { x: 14, y: 8 },
    ], false, DEFAULT_LAYER_IDS.construction)
    const path = draftEntityToPath(entity)!
    expect(path.vertices[0]!.outgoing).toBe('spline')
    const point = pathEdgePointAt(path.vertices, 0, 0.3, false)
    const result = insertDraftPathVertex(entity, 0, point)!
    const next = draftEntityToPath(result)!
    expect(next.vertices).toHaveLength(4)
    expect(next.vertices[0]!.outgoing).toBe('cubic')
    expect(next.vertices[1]!.outgoing).toBe('cubic')
    for (let i = 0; i <= 50; i++) {
      const t = i / 50
      const expected = pathEdgePointAt(path.vertices, 0, 0.3 * t, false)
      const actual = pathEdgePointAt(next.vertices, 0, t, false)
      expect(actual.x).toBeCloseTo(expected.x, 7)
      expect(actual.y).toBeCloseTo(expected.y, 7)
      const unchanged = pathEdgePointAt(next.vertices, 2, t, false)
      const original = pathEdgePointAt(path.vertices, 1, t, false)
      expect(unchanged.x).toBeCloseTo(original.x, 7)
      expect(unchanged.y).toBeCloseTo(original.y, 7)
    }
  })
})
