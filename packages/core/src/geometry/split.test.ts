import { describe, expect, it } from 'vitest'
import { splitPolygonBySegment } from './split.js'

describe('splitPolygonBySegment', () => {
  it('splits a rectangle vertically', () => {
    const rect = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 20 },
      { x: 0, y: 20 },
    ]
    const result = splitPolygonBySegment(rect, { x: 5, y: -1 }, { x: 5, y: 21 })
    expect(result).not.toBeNull()
    const [a, b] = result!
    expect(a.length).toBeGreaterThanOrEqual(3)
    expect(b.length).toBeGreaterThanOrEqual(3)
  })
})
