import { describe, expect, it } from 'vitest'
import type { PathVertex, PatternPiece, Point2D } from '../types.js'
import {
  arcMidpoint,
  buildPathData,
  bulgeFromMidpoint,
  findEdgeInsertPoint,
  flattenVertices,
  getEdgeModeAt,
  getHandleGuides,
  insertPatternPieceVertexOnEdge,
  insertVertexOnPathEdge,
  materializePathSplines,
  movePointPickVertex,
  nearestPointOnPathEdge,
  pathEdgePointAt,
  sampleEdgePolyline,
  samplePathEdgesAdaptive,
  setEdgeMode,
  splitPathEdgeAt,
} from './path.js'
import { nearestEdge } from './point.js'

describe('samplePathEdgesAdaptive', () => {
  it.each(['line', 'quadratic', 'cubic', 'spline', 'arc'] as const)('bounds %s chord error and keeps endpoints without mutating input', (outgoing) => {
    const vertices: PathVertex[] = [
      { x: 0, y: 0, outgoing, handleOut: { x: 3, y: -10 }, arcBulge: 0.8 },
      { x: 12, y: 0, handleIn: { x: 9, y: 10 } },
      { x: 12, y: 12 }, { x: 0, y: 12 },
    ]
    const before = structuredClone(vertices)
    const edges = samplePathEdgesAdaptive(vertices, { toleranceCm: 0.005, maxOffsetCm: 2 })
    expect(vertices).toEqual(before)
    expect(edges).toHaveLength(4)
    const sampled = edges[0]!
    expect(sampled[0]).toEqual({ x: 0, y: 0 })
    expect(sampled.at(-1)).toEqual({ x: 12, y: 0 })
    expect(edges[1]).toHaveLength(2)
    for (let i = 0; i <= 1000; i++) {
      const point = pathEdgePointAt(vertices, 0, i / 1000)
      expect(Math.sqrt(nearestEdge(point.x, point.y, sampled).distSq)).toBeLessThanOrEqual(0.005)
    }
  })

  it('does not mistake an S bend with a midpoint on the chord for a straight line', () => {
    const vertices: PathVertex[] = [
      { x: 0, y: 0, outgoing: 'cubic', handleOut: { x: 3, y: -10 } },
      { x: 12, y: 0, handleIn: { x: 9, y: 10 } }, { x: 0, y: 20 },
    ]
    const sampled = samplePathEdgesAdaptive(vertices)[0]!
    expect(sampled.length).toBeGreaterThan(20)
    expect(Math.min(...sampled.map((p) => p.y))).toBeLessThan(-2)
    expect(Math.max(...sampled.map((p) => p.y))).toBeGreaterThan(2)
  })

  it.each([-2, -0.25, 0.25, 2])('samples signed and major arcs with bulge %s', (arcBulge) => {
    const vertices: PathVertex[] = [{ x: 0, y: 0, outgoing: 'arc', arcBulge }, { x: 10, y: 0 }, { x: 5, y: 20 }]
    const sampled = samplePathEdgesAdaptive(vertices)[0]!
    for (let i = 0; i <= 1000; i++) {
      const p = pathEdgePointAt(vertices, 0, i / 1000)
      expect(Math.sqrt(nearestEdge(p.x, p.y, sampled).distSq)).toBeLessThan(0.005)
    }
  })

  it('allocates more samples for tighter tolerance or larger offset', () => {
    const vertices: PathVertex[] = [
      { x: 0, y: 0, outgoing: 'quadratic', handleOut: { x: 6, y: -10 } },
      { x: 12, y: 0 }, { x: 12, y: 12 }, { x: 0, y: 12 },
    ]
    const coarse = samplePathEdgesAdaptive(vertices, { toleranceCm: 0.1 })[0]!.length
    expect(samplePathEdgesAdaptive(vertices, { toleranceCm: 0.001 })[0]!.length).toBeGreaterThan(coarse)
    expect(samplePathEdgesAdaptive(vertices, { toleranceCm: 0.1, maxOffsetCm: 100 })[0]!.length).toBeGreaterThan(coarse)
  })

  it('uses only endpoints for straight Beziers and rejects unresolved backtracking', () => {
    const vertices: PathVertex[] = [
      { x: 0, y: 0, outgoing: 'cubic', handleOut: { x: 4, y: 0 } },
      { x: 12, y: 0, handleIn: { x: 8, y: 0 } }, { x: 0, y: 12 },
    ]
    expect(samplePathEdgesAdaptive(vertices)[0]).toHaveLength(2)
    vertices[0]!.handleOut = { x: 30, y: 0 }
    vertices[1]!.handleIn = { x: -30, y: 0 }
    expect(() => samplePathEdgesAdaptive(vertices, { maxOffsetCm: 1 })).toThrow(/退化折返|精度/)
  })

  it('fails explicitly when the requested precision exceeds the sampling budget', () => {
    const vertices: PathVertex[] = [{ x: 0, y: 0, outgoing: 'arc', arcBulge: 1 }, { x: 1e8, y: 0 }, { x: 0, y: 1e8 }]
    expect(() => samplePathEdgesAdaptive(vertices, { toleranceCm: 1e-10 })).toThrow(/精度/)
    expect(() => samplePathEdgesAdaptive(vertices, { toleranceCm: 0 })).toThrow(/无效/)
    expect(() => samplePathEdgesAdaptive([{ x: NaN, y: 0 }])).toThrow(/无效/)
  })
})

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

function expectPoint(actual: Point2D, expected: Point2D) {
  expect(actual.x).toBeCloseTo(expected.x, 8)
  expect(actual.y).toBeCloseTo(expected.y, 8)
}

const curvedPath: PathVertex[] = [
  { x: 0, y: 0, outgoing: 'cubic', handleIn: { x: -2, y: 1 }, handleOut: { x: 1, y: -8 }, structurePointId: 'start' },
  { x: 12, y: 0, handleIn: { x: 9, y: -3 }, outgoing: 'quadratic', handleOut: { x: 15, y: 4 } },
  { x: 12, y: 10, outgoing: 'cubic', handleOut: { x: 5, y: 12 } },
]

function cubic(t: number): Point2D {
  const u = 1 - t
  return { x: 3 * u * u * t + 27 * u * t * t + 12 * t ** 3, y: -24 * u * u * t - 9 * u * t * t }
}

function assertSubdivided(
  original: PathVertex[], next: PathVertex[], edge: number, t: number, closed: boolean,
) {
  for (let i = 0; i < 81; i++) {
    const u = i / 80
    expectPoint(pathEdgePointAt(next, edge, u, closed), pathEdgePointAt(original, edge, t * u, closed))
    expectPoint(pathEdgePointAt(next, edge + 1, u, closed), pathEdgePointAt(original, edge, t + (1 - t) * u, closed))
  }
  const count = closed ? original.length : original.length - 1
  for (let i = 0; i < count; i++) {
    if (i === edge) continue
    for (let s = 0; s <= 20; s++) {
      expectPoint(pathEdgePointAt(next, i > edge ? i + 1 : i, s / 20, closed),
        pathEdgePointAt(original, i, s / 20, closed))
    }
  }
}

describe('shape-preserving subdivision', () => {
  it.each([0.07, 0.37, 0.81])('subdivides cubic controls exactly at t=%s', (t) => {
    const original = structuredClone(curvedPath)
    const next = splitPathEdgeAt(original, 0, t)
    assertSubdivided(original, next, 0, t, true)
    for (let i = 0; i <= 100; i++) expectPoint(pathEdgePointAt(next, 0, i / 100), cubic(t * i / 100))
    expect(next[0]!.handleIn).toEqual(original[0]!.handleIn)
    expect(next[0]!.structurePointId).toBe('start')
    expect(next[1]!.structurePointId).toBeUndefined()
    expect(original).toEqual(curvedPath)
  })

  it('projects a click onto the actual curve, not a sampled chord', () => {
    const point = cubic(0.413)
    const hit = nearestPointOnPathEdge(curvedPath, 0, point)
    expect(hit.t).toBeCloseTo(0.413, 9)
    expectPoint(hit.point, point)
    const next = insertVertexOnPathEdge(curvedPath, 0, point)
    expectPoint(next[1]!, point)
    assertSubdivided(curvedPath, next, 0, hit.t, true)
  })

  it('projects onto the correct branch of a narrow folded cubic', () => {
    const vertices: PathVertex[] = [
      { x: 0, y: 0, outgoing: 'cubic', handleOut: { x: 1, y: 100 } },
      { x: 1, y: 0, handleIn: { x: 1, y: -100 } },
    ]
    const point = { x: 0.999, y: -21.6 }
    const hit = nearestPointOnPathEdge(vertices, 0, point, false)
    expect(hit.t).toBeCloseTo(0.9, 10)
    expect(hit.distSq).toBeLessThan(1e-18)
    const next = insertVertexOnPathEdge(vertices, 0, point, false)
    expectPoint(next[1]!, point)
    assertSubdivided(vertices, next, 0, 0.9, false)
  })

  it('finds an off-curve quadratic normal projection', () => {
    const vertices: PathVertex[] = [
      { x: 0, y: 0, outgoing: 'quadratic', handleOut: { x: 5, y: 10 } },
      { x: 10, y: 0 },
    ]
    const hit = nearestPointOnPathEdge(vertices, 0, { x: 2.84, y: 4.4 }, false)
    expect(hit.t).toBeCloseTo(0.3, 10)
    expectPoint(hit.point, { x: 3, y: 4.2 })
  })

  it('retains repeated stationary roots and handles a constant curve', () => {
    const folded: PathVertex[] = [
      { x: 0.25, y: 0, outgoing: 'quadratic', handleOut: { x: -0.25, y: 0 } },
      { x: 0.25, y: 0 },
    ]
    expect(nearestPointOnPathEdge(folded, 0, { x: 0, y: 0 }, false).t).toBeCloseTo(0.5, 10)
    const constant: PathVertex[] = [{ x: 1, y: 2, outgoing: 'cubic' }, { x: 1, y: 2 }]
    expect(nearestPointOnPathEdge(constant, 0, { x: 3, y: 4 }, false)).toEqual({
      t: 0, point: { x: 1, y: 2 }, distSq: 8,
    })
  })

  it('subdivides a quadratic without dropping adjacent cubic handles', () => {
    const next = splitPathEdgeAt(curvedPath, 1, 0.29)
    expect(next[1]!.outgoing).toBe('quadratic')
    expect(next[2]!.outgoing).toBe('quadratic')
    expect(next[1]!.handleIn).toEqual(curvedPath[1]!.handleIn)
    assertSubdivided(curvedPath, next, 1, 0.29, true)
  })

  it('updates the first incoming control when splitting the closing edge', () => {
    const next = splitPathEdgeAt(curvedPath, 2, 0.62)
    expect(next[0]!.handleOut).toEqual(curvedPath[0]!.handleOut)
    expect(next[0]!.handleIn).not.toEqual(curvedPath[0]!.handleIn)
    assertSubdivided(curvedPath, next, 2, 0.62, true)
  })

  it.each([false, true])('freezes dependent spline tangents (closed=%s)', (closed) => {
    const vertices: PathVertex[] = [
      { x: 0, y: 0, outgoing: 'spline' }, { x: 7, y: -4, outgoing: 'spline' },
      { x: 15, y: 2, outgoing: 'spline' }, { x: 6, y: 13, outgoing: 'spline' },
    ]
    const next = splitPathEdgeAt(vertices, 1, 0.42, closed)
    assertSubdivided(vertices, next, 1, 0.42, closed)
    const point = pathEdgePointAt(vertices, 1, 0.42, closed)
    expect(nearestPointOnPathEdge(vertices, 1, point, closed).t).toBeCloseTo(0.42, 10)
    expect(next.slice(0, closed ? next.length : -1).every(v => v.outgoing === 'cubic')).toBe(true)
    expect(buildPathData(vertices, closed)).toBe(buildPathData(materializePathSplines(vertices, closed), closed))
  })

  it('preserves neighboring splines even when inserting on a straight edge', () => {
    const vertices: PathVertex[] = [
      { x: 0, y: 0, outgoing: 'spline' }, { x: 8, y: -4, outgoing: 'line' },
      { x: 14, y: 6, outgoing: 'spline' }, { x: 2, y: 11, outgoing: 'spline' },
    ]
    assertSubdivided(vertices, splitPathEdgeAt(vertices, 1, 0.3), 1, 0.3, true)
  })

  it.each([0, 1])('does not insert duplicate endpoints at t=%s', (t) => {
    expect(splitPathEdgeAt(curvedPath, 0, t)).toEqual(curvedPath)
    expect(insertVertexOnPathEdge(curvedPath, 0, t === 0 ? curvedPath[0]! : curvedPath[1]!)).toEqual(curvedPath)
  })

  it('remaps and duplicates per-edge seam overrides without mutating the piece', () => {
    const piece: PatternPiece = {
      id: 'cup', name: 'Cup', vertices: structuredClone(curvedPath), defaultSeamAllowance: 0.6,
      edgeSeamAllowances: [{ edgeIndex: 0, valueCm: 1 }, { edgeIndex: 2, valueCm: 1.5 }],
      structurePoints: [{ id: 'start', label: 'A', x: 0, y: 0 }], grainAngle: 35,
    }
    const original = structuredClone(piece)
    const next = insertPatternPieceVertexOnEdge(piece, 0, cubic(0.4))
    expect(next.edgeSeamAllowances).toEqual([
      { edgeIndex: 0, valueCm: 1 }, { edgeIndex: 1, valueCm: 1 }, { edgeIndex: 3, valueCm: 1.5 },
    ])
    expect(next.structurePoints).toEqual(piece.structurePoints)
    expect(next.defaultSeamAllowance).toBe(0.6)
    expect(next.grainAngle).toBe(35)
    expect(piece).toEqual(original)
  })
})

describe('arc geometry consistency', () => {
  it.each([0.25, -0.25, 1, -1, 2, -2])('preserves radius and sweep for bulge=%s', (bulge) => {
    const vertices: PathVertex[] = [{ x: 0, y: 0, outgoing: 'arc', arcBulge: bulge }, { x: 12, y: 0 }]
    const centerY = 3 * (1 - bulge ** 2) / bulge
    const radius = Math.hypot(6, centerY)
    const sampled = sampleEdgePolyline(vertices, 0, false, 80)
    expectPoint(sampled[0]!, vertices[0]!)
    expectPoint(sampled[80]!, vertices[1]!)
    expectPoint(sampled[40]!, { x: 6, y: -6 * bulge })
    expectPoint(arcMidpoint(vertices[0]!, vertices[1]!, bulge), sampled[40]!)
    for (const point of sampled) expect(Math.hypot(point.x - 6, point.y - centerY)).toBeCloseTo(radius, 8)
    const target = pathEdgePointAt(vertices, 0, 0.413, false)
    expect(nearestPointOnPathEdge(vertices, 0, target, false).t).toBeCloseTo(0.413, 10)
    const next = splitPathEdgeAt(vertices, 0, 0.37, false)
    expect(next[0]!.arcBulge).toBeCloseTo(Math.tan(Math.atan(bulge) * 0.37), 12)
    expect(next[1]!.arcBulge).toBeCloseTo(Math.tan(Math.atan(bulge) * 0.63), 12)
    assertSubdivided(vertices, next, 0, 0.37, false)
    const guides = getHandleGuides(vertices, false)
    expectPoint({ x: guides[0]!.handleX, y: guides[0]!.handleY }, sampled[40]!)
  })

  it('keeps projections within the finite arc rather than the rest of its circle', () => {
    const vertices: PathVertex[] = [{ x: 0, y: 0, outgoing: 'arc', arcBulge: 1 }, { x: 12, y: 0 }]
    const hit = nearestPointOnPathEdge(vertices, 0, { x: 6, y: 10 }, false)
    expect(hit.t).toBe(0)
    expectPoint(hit.point, { x: 0, y: 0 })
  })

  it('keeps a zero-bulge arc straight and a coincident-endpoint midpoint finite', () => {
    const vertices: PathVertex[] = [{ x: 0, y: 0, outgoing: 'arc', arcBulge: 0 }, { x: 12, y: 0 }]
    assertSubdivided(vertices, splitPathEdgeAt(vertices, 0, 0.4, false), 0, 0.4, false)
    expect(nearestPointOnPathEdge(vertices, 0, { x: 6, y: 2 }, false)).toEqual({
      t: 0.5, point: { x: 6, y: 0 }, distSq: 4,
    })
    expect(arcMidpoint({ x: 1, y: 2 }, { x: 1, y: 2 }, 0.25)).toEqual({ x: 1, y: 2 })
  })
})
