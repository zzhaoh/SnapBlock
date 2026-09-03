import { describe, expect, it } from 'vitest'
import { boundingBox, offsetPolygon, point } from './point.js'

describe('offsetPolygon', () => {
  it('offsets a square outward on all sides', () => {
    const square = [point(0, 0), point(10, 0), point(10, 10), point(0, 10)]
    const out = offsetPolygon(square, 1)
    const bb = boundingBox(out)
    expect(bb.minX).toBeCloseTo(-1, 1)
    expect(bb.minY).toBeCloseTo(-1, 1)
    expect(bb.maxX).toBeCloseTo(11, 1)
    expect(bb.maxY).toBeCloseTo(11, 1)
  })

  it('does not create long miter spikes on acute bikini-like corners', () => {
    const bikiniTop = [
      point(-40, 0),
      point(40, 0),
      point(34, 12),
      point(0, 30),
      point(-34, 12),
    ]
    const out = offsetPolygon(bikiniTop, 1)
    for (const p of out) {
      expect(p.y).toBeGreaterThan(-3)
      expect(p.y).toBeLessThan(35)
      expect(p.x).toBeGreaterThan(-45)
      expect(p.x).toBeLessThan(45)
    }
    const topLeft = out[0]!
    expect(Math.hypot(topLeft.x + 40, topLeft.y)).toBeLessThan(4)
  })

  it('returns a copy when distance is zero', () => {
    const tri = [point(0, 0), point(10, 0), point(5, 8)]
    const out = offsetPolygon(tri, 0)
    expect(out[0]).toEqual(tri[0])
  })
})
