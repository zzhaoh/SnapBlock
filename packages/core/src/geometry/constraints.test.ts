import { describe, expect, it } from 'vitest'
import { edgeLength, vertexInteriorAngleDeg } from './metrics.js'
import {
  setEdgeLength,
  setLineEdgeLength,
  setVertexInteriorAngle,
  setVertexPosition,
} from './constraints.js'
import { setEdgeMode } from './path.js'

describe('constraints', () => {
  it('sets straight edge length', () => {
    const vertices = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
    ]
    const next = setLineEdgeLength(vertices, 0, 20, false)
    expect(edgeLength(next, 0, false)).toBeCloseTo(20, 3)
    expect(next[1]!.x).toBeCloseTo(20, 3)
  })

  it('sets vertex position', () => {
    const vertices = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
    ]
    const next = setVertexPosition(vertices, 1, 12, 3)
    expect(next[1]!.x).toBeCloseTo(12, 3)
    expect(next[1]!.y).toBeCloseTo(3, 3)
  })

  it('sets square corner angle', () => {
    const vertices = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
    ]
    const next = setVertexInteriorAngle(vertices, 1, 120)
    expect(vertexInteriorAngleDeg(next, 1)).toBeCloseTo(120, 1)
  })

  it('scales cubic edge length', () => {
    const base = setEdgeMode(
      [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 10 },
      ],
      0,
      'cubic',
    )
    const current = edgeLength(base, 0, false)
    const next = setEdgeLength(base, 0, current * 2, false)
    expect(edgeLength(next, 0, false)).toBeCloseTo(current * 2, 1)
  })
})
