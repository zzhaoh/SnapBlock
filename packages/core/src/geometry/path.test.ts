import { describe, expect, it } from 'vitest'
import type { Point2D } from '../types.js'
import {
  arcMidpoint,
  buildPathData,
  bulgeFromMidpoint,
  findEdgeInsertPoint,
  flattenVertices,
  getEdgeModeAt,
  getHandleGuides,
  insertVertexOnPathEdge,
  movePointPickVertex,
  setEdgeMode,
} from './path.js'

describe('buildPathData', () => {
  it('builds straight polygon path', () => {
    const vertices = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
    ]
    expect(buildPathData(vertices)).toContain('L 10 0')
    expect(buildPathData(vertices)).toContain('Z')
  })

  it('builds cubic bezier segment', () => {
    const vertices = setEdgeMode(
      [
        { x: 0, y: 0 },
        { x: 10, y: 10 },
      ],
      0,
      'cubic',
    )
    const d = buildPathData(vertices, false)
    expect(d).toContain('C ')

    const guides = getHandleGuides(vertices)
    expect(guides.filter((g) => g.kind === 'out')).toHaveLength(1)
    expect(guides.filter((g) => g.kind === 'in')).toHaveLength(1)
  })

  it('collinear cubic handles render as straight segment', () => {
    const vertices = setEdgeMode(
      [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
      ],
      0,
      'cubic',
    )
    const flat = flattenVertices(vertices, false, 32)
    for (const p of flat) {
      expect(p.y).toBeCloseTo(0, 4)
    }
  })

  it('builds quadratic segment', () => {
    const vertices = setEdgeMode(
      [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
      ],
      0,
      'quadratic',
    )
    expect(buildPathData(vertices, false)).toContain('Q ')
  })

  it('builds arc segment', () => {
    const vertices = setEdgeMode(
      [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
      ],
      0,
      'arc',
    )
    expect(buildPathData(vertices, false)).toContain('A ')
  })

  it('builds spline segment', () => {
    const vertices = setEdgeMode(
      [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 10 },
        { x: 0, y: 10 },
      ],
      0,
      'spline',
    )
    expect(flattenVertices(vertices).length).toBeGreaterThan(4)
    expect(getEdgeModeAt(vertices, 0)).toBe('spline')
  })

  it('switches back to line', () => {
    const curved = setEdgeMode(
      [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
      ],
      0,
      'cubic',
    )
    const straight = setEdgeMode(curved, 0, 'line')
    expect(getEdgeModeAt(straight, 0)).toBe('line')
  })
})

describe('arc bulge', () => {
  it('roundtrips midpoint and bulge', () => {
    const from = { x: 0, y: 0 }
    const to = { x: 10, y: 0 }
    const bulge = 0.3
    const mid = arcMidpoint(from, to, bulge)
    expect(bulgeFromMidpoint(from, to, mid)).toBeCloseTo(bulge, 4)
  })
})

describe('movePointPickVertex', () => {
  it('keeps adjacent edges straight while point stays on the chord', () => {
    const vertices = [
      { x: 0, y: 0, outgoing: 'line' as const },
      { x: 5, y: 0, outgoing: 'line' as const },
      { x: 10, y: 0, outgoing: 'line' as const },
    ]
    const next = movePointPickVertex(vertices, 1, 5, 0)
    expect(getEdgeModeAt(next, 0)).toBe('line')
    expect(getEdgeModeAt(next, 1)).toBe('line')
  })

  it('turns adjacent edges into smooth cubics when point moves off the line', () => {
    const vertices = [
      { x: 0, y: 0, outgoing: 'line' as const },
      { x: 5, y: 0, outgoing: 'line' as const },
      { x: 10, y: 0, outgoing: 'line' as const },
    ]
    const next = movePointPickVertex(vertices, 1, 5, 2)
    expect(getEdgeModeAt(next, 0)).toBe('cubic')
    expect(getEdgeModeAt(next, 1)).toBe('cubic')
    const flat = flattenVertices(next, false, 32)
    expect(Math.max(...flat.map((pt) => pt.y))).toBeGreaterThan(1.2)
    expect(buildPathData(next, false)).toContain('C ')
  })

  it('does not loop when dragging a bottom point outward on a wide edge', () => {
    const vertices = [
      { x: 0, y: 0, outgoing: 'line' as const },
      { x: 5, y: 0, outgoing: 'line' as const },
      { x: 10, y: 0, outgoing: 'line' as const },
      { x: 10, y: 10, outgoing: 'line' as const },
      { x: 0, y: 10, outgoing: 'line' as const },
    ]
    const next = movePointPickVertex(vertices, 1, 5, -6)
    const flat = flattenVertices(next, true, 48)
    expect(hasPolylineSelfIntersection(flat)).toBe(false)
    expect(flat.some((pt) => pt.y < -4)).toBe(true)
  })
})

function segmentsIntersect(a1: Point2D, a2: Point2D, b1: Point2D, b2: Point2D): boolean {
  const cross = (p: Point2D, q: Point2D, r: Point2D) =>
    (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x)
  const onSegment = (p: Point2D, q: Point2D, r: Point2D) =>
    Math.min(p.x, r.x) <= q.x &&
    q.x <= Math.max(p.x, r.x) &&
    Math.min(p.y, r.y) <= q.y &&
    q.y <= Math.max(p.y, r.y)

  const d1 = cross(a1, a2, b1)
  const d2 = cross(a1, a2, b2)
  const d3 = cross(b1, b2, a1)
  const d4 = cross(b1, b2, a2)

  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) {
    return true
  }
  if (d1 === 0 && onSegment(a1, b1, a2)) return true
  if (d2 === 0 && onSegment(a1, b2, a2)) return true
  if (d3 === 0 && onSegment(b1, a1, b2)) return true
  if (d4 === 0 && onSegment(b1, a2, b2)) return true
  return false
}

function hasPolylineSelfIntersection(points: Point2D[]): boolean {
  for (let i = 0; i < points.length - 1; i++) {
    for (let j = i + 2; j < points.length - 1; j++) {
      if (i === 0 && j === points.length - 2) continue
      const a1 = points[i]!
      const a2 = points[i + 1]!
      const b1 = points[j]!
      const b2 = points[j + 1]!
      if (segmentsIntersect(a1, a2, b1, b2)) return true
    }
  }
  return false
}

describe('insertVertexOnPathEdge', () => {
  it('splits one edge into two when inserting a vertex', () => {
    const vertices = [
      { x: 0, y: 0, outgoing: 'line' as const },
      { x: 10, y: 0, outgoing: 'line' as const },
      { x: 10, y: 10, outgoing: 'line' as const },
      { x: 0, y: 10, outgoing: 'line' as const },
    ]
    const next = insertVertexOnPathEdge(vertices, 0, { x: 5, y: 0 })
    expect(next).toHaveLength(5)
    expect(next[1]).toEqual({ x: 5, y: 0, outgoing: 'line' })
  })

  it('finds edge insert point away from corners', () => {
    const vertices = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
    ]
    const hit = findEdgeInsertPoint(5, 0.2, vertices)
    expect(hit?.edgeIndex).toBe(0)
    expect(hit?.point.x).toBeCloseTo(5)
    expect(hit?.vertexIndex).toBe(1)

    expect(findEdgeInsertPoint(0.1, 0, vertices)).toBeNull()
  })
})
