import { findPolylineSelfIntersections } from '../geometry/intersections.js'
import { describe, expect, it } from 'vitest'
import { offsetPathVertices, offsetPieceSeamOutline, SeamOutlineError } from './offset-path.js'
import { nearestEdge, pointInPolygon } from '../geometry/point.js'
import { pathEdgePointAt, samplePathEdgesAdaptive } from '../geometry/path.js'
import type { PathVertex, Point2D } from '../types.js'

const foldedCurve: PathVertex[] = [
  { x: 0, y: 0, outgoing: 'cubic', handleOut: { x: 1.7146855840091493, y: -3.4293711680182986 } },
  { x: 6.963886275353524, y: -4.4078202000373015, outgoing: 'cubic',
    handleIn: { x: 4.409420052021231, y: -4.898644568030733 },
    handleOut: { x: 5.06629838685856, y: -9.125300270457886 } },
  { x: 12, y: 0, outgoing: 'line', handleIn: { x: 10.71468558400915, y: -2.5706288319817014 } },
  { x: 12, y: 12 }, { x: 0, y: 12 },
]

function expectSimple(outline: Point2D[]) {
  expect(outline.length).toBeGreaterThanOrEqual(3)
  expect(outline.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true)
  expect(outline[0]).not.toEqual(outline.at(-1))
  expect(findPolylineSelfIntersections(outline)).toEqual([])
}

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
    expectSimple(out)
  }
})

describe('robust variable-width seam envelopes', () => {
  it.each([0, 1])('rejects shallow curve crossings below the display tolerance with width %s', (width) => {
    const vertices: PathVertex[] = [
      { x: 0, y: 0, outgoing: 'quadratic', handleOut: { x: 5, y: 3 } },
      { x: 10, y: -3 }, { x: 10, y: 0.9999 }, { x: 0, y: 0.9999 },
    ]
    expect(() => offsetPieceSeamOutline(vertices, vertices.map(() => width))).toThrow(/自交/)
  })

  it.each([0, 1])('rejects pinched source vertices instead of dropping an edge endpoint, width %s', (width) => {
    const vertices: PathVertex[] = [
      { x: 0, y: 0, outgoing: 'cubic', handleOut: { x: 0, y: -5 } },
      { x: 0, y: 0, handleIn: { x: 5, y: 0 } }, { x: 10, y: 10 }, { x: -10, y: 10 },
    ]
    expect(() => offsetPieceSeamOutline(vertices, vertices.map(() => width))).toThrow(/自交|退化/)
  })

  it('keeps all source corners when tiny positive strips round to zero', () => {
    const outline = offsetPieceSeamOutline(rect(10, 10), [1e-9, 1e-9, 1e-9, 1e-9])
    expectSimple(outline)
    for (const p of rect(10, 10)) expect(nearestEdge(p.x, p.y, outline).distSq).toBeLessThan(1e-14)
  })

  it('reuses results without exposing cached arrays or ignoring in-place edits', () => {
    const vertices = structuredClone(foldedCurve)
    const widths = [1.2, 1.2, 0.6, 2, 0.6]
    const original = offsetPieceSeamOutline(vertices, widths)
    const same = offsetPieceSeamOutline(vertices, widths)
    same[0]!.x = 12345
    expect(offsetPieceSeamOutline(vertices, widths)).toEqual(original)
    vertices[1]!.handleOut!.x += 0.1
    expect(offsetPieceSeamOutline(vertices, widths)).not.toEqual(original)
    const afterHandle = offsetPieceSeamOutline(vertices, widths)
    widths[3] = 3
    expect(offsetPieceSeamOutline(vertices, widths)).not.toEqual(afterHandle)
    offsetPieceSeamOutline(rect(10, 10), new Array<number>(4))
    expect(() => offsetPieceSeamOutline(rect(10, 10), [NaN, NaN, NaN, NaN])).toThrow(SeamOutlineError)
  })

  it('cleans the folded handle regression without changing the net or widths', () => {
    const before = structuredClone(foldedCurve)
    const allowances = [1.2, 1.2, 0.6, 2, 0.6]
    const outline = offsetPieceSeamOutline(foldedCurve, allowances)
    expectSimple(outline)
    expect(foldedCurve).toEqual(before)
    expect(allowances).toEqual([1.2, 1.2, 0.6, 2, 0.6])
    expect(Math.max(...outline.map((p) => p.y))).toBeCloseTo(14, 7)
    expect(Math.min(...outline.map((p) => p.x))).toBeGreaterThan(-2)
    for (const point of samplePathEdgesAdaptive(foldedCurve).flat()) {
      expect(pointInPolygon(point.x, point.y, outline)
        || nearestEdge(point.x, point.y, outline).distSq < 0.005 ** 2).toBe(true)
    }
  })

  it.each([0.1, 1, 3, 10])('handles concave curvature with %s cm allowance', (allowance) => {
    const vertices: PathVertex[] = [
      { x: 0, y: 0 },
      { x: 4, y: 0, outgoing: 'cubic', handleOut: { x: 4, y: 8 } },
      { x: 6, y: 0, handleIn: { x: 6, y: 8 } },
      { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 },
    ]
    expectSimple(offsetPathVertices(vertices, vertices.map(() => allowance)))
  })

  it('bounds acute convex corners instead of extending an unbounded miter', () => {
    const triangle = [{ x: 0, y: 0 }, { x: 30, y: 0 }, { x: 0.1, y: 0.2 }]
    const outline = offsetPathVertices(triangle, [1, 1, 1], { miterLimit: 2 })
    expectSimple(outline)
    for (const p of outline) expect(nearestEdge(p.x, p.y, triangle).distSq).toBeLessThanOrEqual(4 + 1e-6)
  })

  it('preserves unequal widths and zero allowance at collinear transitions', () => {
    const vertices = [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }]
    const outline = offsetPathVertices(vertices, [0, 2, 1, 0, 1])
    expectSimple(outline)
    for (const point of [{ x: 2, y: 0 }, { x: 8, y: -2 }, { x: 11, y: 5 }, { x: 5, y: 10 }]) {
      expect(nearestEdge(point.x, point.y, outline).distSq).toBeLessThan(1e-14)
    }
  })

  it.each([-1, 1])('offsets circular arcs within 0.05mm in winding %s', (sign) => {
    const vertices: PathVertex[] = Array.from({ length: 4 }, (_, i) => ({
      x: 4 * Math.cos(sign * i * Math.PI / 2), y: 4 * Math.sin(sign * i * Math.PI / 2),
      outgoing: 'arc', arcBulge: sign * Math.tan(Math.PI / 8),
    }))
    const outline = offsetPathVertices(vertices, [2, 2, 2, 2])
    expectSimple(outline)
    for (let i = 0; i < 720; i++) {
      const angle = i * Math.PI / 360
      expect(Math.sqrt(nearestEdge(6 * Math.cos(angle), 6 * Math.sin(angle), outline).distSq)).toBeLessThan(0.005)
    }
  })

  it('zero allowance retains a sampled curve rather than its chord', () => {
    const outline = offsetPathVertices(foldedCurve, [0, 0, 0, 0, 0])
    expectSimple(outline)
    for (let edge = 0; edge < 2; edge++) {
      for (let i = 0; i <= 256; i++) {
        const p = pathEdgePointAt(foldedCurve, edge, i / 256)
        expect(Math.sqrt(nearestEdge(p.x, p.y, outline).distSq)).toBeLessThan(0.005)
      }
    }
  })

  it('rejects a new hole rather than discarding it and choosing an outer ring', () => {
    const vertices = [[0, 0], [4, 0], [4, 4], [2, 4], [2, 8], [8, 8], [8, 4], [6, 4], [6, 0], [10, 0], [10, 10], [0, 10]]
      .map(([x, y]) => ({ x: x!, y: y! }))
    expect(() => offsetPathVertices(vertices, vertices.map(() => 1.1))).toThrow(/孔洞/)
  })

  it('closes a narrow notch when no hole remains', () => {
    const vertices = [[0, 0], [4, 0], [4, 6], [6, 6], [6, 0], [10, 0], [10, 10], [0, 10]]
      .map(([x, y]) => ({ x: x!, y: y! }))
    expectSimple(offsetPathVertices(vertices, vertices.map(() => 1.1)))
  })

  it.each([
    { vertices: [{ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }, { x: 10, y: 0 }] },
    { vertices: [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 2, y: 0 }, { x: 5, y: 10 }, { x: 0, y: 10 }] },
    { vertices: [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }] },
  ])('rejects crossing, overlapping or degenerate input', ({ vertices }) => {
    expect(() => offsetPathVertices(vertices, vertices.map(() => 1))).toThrow(SeamOutlineError)
  })

  it.each([-1, NaN, Infinity])('rejects invalid width %s', (width) => {
    expect(() => offsetPathVertices(rect(10, 10), [width, 1, 1, 1])).toThrow(SeamOutlineError)
  })
})
