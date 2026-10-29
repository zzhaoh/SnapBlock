import { findPolylineSelfIntersections } from '../validation/piece-validation.js'
import { describe, expect, it } from 'vitest'
import { offsetPathVertices, offsetPieceSeamOutline } from './offset-path.js'
import type { PathVertex } from '../types.js'

function rect(w: number, h: number): PathVertex[] {
  return [
    { x: 0, y: 0 },
    { x: w, y: 0 },
    { x: w, y: h },
    { x: 0, y: h },
  ]
}

describe('offsetPathVertices', () => {
  it('expands axis-aligned rectangle uniformly', () => {
    const allowances = [1, 1, 1, 1]
    const out = offsetPathVertices(rect(10, 10), allowances)
    expect(out.length).toBeGreaterThanOrEqual(4)

    const xs = out.map((p) => p.x)
    const ys = out.map((p) => p.y)
    expect(Math.min(...xs)).toBeCloseTo(-1, 1)
    expect(Math.max(...xs)).toBeCloseTo(11, 1)
    expect(Math.min(...ys)).toBeCloseTo(-1, 1)
    expect(Math.max(...ys)).toBeCloseTo(11, 1)
  })

  it('supports per-edge different allowances', () => {
    const allowances = [2, 1, 0.5, 1]
    const out = offsetPathVertices(rect(10, 10), allowances)
    const xs = out.map((p) => p.x)
    const ys = out.map((p) => p.y)
    expect(Math.min(...xs)).toBeCloseTo(-1, 1)
    expect(Math.max(...xs)).toBeCloseTo(11, 1)
    expect(Math.min(...ys)).toBeCloseTo(-2, 1)
    expect(Math.max(...ys)).toBeCloseTo(10.5, 1)
  })

  it('offsets cubic bezier edge outward', () => {
    const vertices: PathVertex[] = [
      { x: 0, y: 0 },
      {
        x: 10,
        y: 0,
        outgoing: 'cubic',
        handleOut: { x: 5, y: 8 },
      },
      {
        x: 20,
        y: 0,
        handleIn: { x: 15, y: 8 },
      },
      { x: 20, y: 10 },
      { x: 0, y: 10 },
    ]
    const allowances = [1, 1, 1, 1, 1]
    const out = offsetPieceSeamOutline(vertices, allowances)
    expect(out.length).toBeGreaterThan(8)

    const maxY = Math.max(...out.map((p) => p.y))
    expect(maxY).toBeGreaterThan(10)
  })
})


it('produces a simple closed rectangle outline in either winding', () => {
  for (const vertices of [rect(10,10),rect(10,10).reverse()]) {
    const out = offsetPathVertices(vertices,[1,1,1,1])
    expect(out[0]).not.toEqual(out[out.length-1])
    expect(findPolylineSelfIntersections(out)).toEqual([])
  }
})
