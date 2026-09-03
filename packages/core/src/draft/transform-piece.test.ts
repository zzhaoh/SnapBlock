import { describe, expect, it } from 'vitest'
import { rotatePatternPiece, scalePatternPiece } from './transform-piece.js'
import type { PatternPiece } from '../types.js'
import { flattenVertices } from '../geometry/path.js'

function squarePiece(): PatternPiece {
  return {
    id: 'sq',
    name: '方形',
    vertices: [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
    ],
    grainAngle: 0,
    structurePoints: [{ id: 'sp1', label: '中心', x: 5, y: 5 }],
  }
}

describe('rotatePatternPiece', () => {
  it('rotates vertices 90° around center', () => {
    const piece = squarePiece()
    const rotated = rotatePatternPiece(piece, 90, { x: 5, y: 5 })
    const flat = flattenVertices(rotated.vertices)
    expect(flat.some((p) => Math.abs(p.x - 10) < 0.01 && Math.abs(p.y - 0) < 0.01)).toBe(true)
    expect(flat.some((p) => Math.abs(p.x - 10) < 0.01 && Math.abs(p.y - 10) < 0.01)).toBe(true)
    expect(flat.some((p) => Math.abs(p.x - 0) < 0.01 && Math.abs(p.y - 10) < 0.01)).toBe(true)
    expect(flat.some((p) => Math.abs(p.x - 0) < 0.01 && Math.abs(p.y - 0) < 0.01)).toBe(true)
  })

  it('updates grain angle and structure points', () => {
    const piece = squarePiece()
    const rotated = rotatePatternPiece(piece, 45)
    expect(rotated.grainAngle).toBeCloseTo(45, 5)
    expect(rotated.structurePoints?.[0]?.x).toBeCloseTo(5, 1)
    expect(rotated.structurePoints?.[0]?.y).toBeCloseTo(5, 1)
  })
})

describe('scalePatternPiece', () => {
  it('scales vertices from center', () => {
    const piece = squarePiece()
    const scaled = scalePatternPiece(piece, 2, { x: 5, y: 5 })
    const flat = flattenVertices(scaled.vertices)
    expect(flat.some((p) => Math.abs(p.x + 5) < 0.01 && Math.abs(p.y + 5) < 0.01)).toBe(true)
    expect(flat.some((p) => Math.abs(p.x - 15) < 0.01 && Math.abs(p.y - 15) < 0.01)).toBe(true)
  })

  it('preserves grain angle', () => {
    const piece = squarePiece()
    const scaled = scalePatternPiece(piece, 0.5)
    expect(scaled.grainAngle).toBe(0)
  })
})
