import { describe, expect, it } from 'vitest'
import type { PathVertex, PatternPiece, Point2D } from '../types.js'
import { segmentIntersection, splitPatternPieceBySegment, splitPolygonBySegment } from './split.js'

const rectangle: PathVertex[] = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }]
const makePiece = (vertices: PathVertex[]): PatternPiece => ({ id: 'original', name: 'Original', vertices })
const distance = (a: Point2D, b: Point2D) => Math.hypot(a.x - b.x, a.y - b.y)

// Independent power-basis evaluation and Green integration avoid validating the solver against itself.
function power(vertices: PathVertex[], edge: number, axis: 'x' | 'y'): number[] {
  const n = vertices.length
  const a = vertices[edge]!
  const b = vertices[(edge + 1) % n]!
  const p = a[axis]
  const q = b[axis]
  if (a.outgoing === 'quadratic') {
    const c = a.handleOut?.[axis] ?? (p + q) / 2
    return [p, 2 * (c - p), p - 2 * c + q]
  }
  if (a.outgoing === 'cubic') {
    const c = a.handleOut?.[axis] ?? p
    const d = b.handleIn?.[axis] ?? q
    return [p, 3 * (c - p), 3 * (p - 2 * c + d), -p + 3 * c - 3 * d + q]
  }
  if (a.outgoing === 'spline') {
    const previous = vertices[(edge - 1 + n) % n]![axis]
    const next = vertices[(edge + 2) % n]![axis]
    return [p, (q - previous) / 2, (2 * previous - 5 * p + 4 * q - next) / 2,
      (-previous + 3 * p - 3 * q + next) / 2]
  }
  return [p, q - p]
}

function circle(vertices: PathVertex[], edge: number) {
  const a = vertices[edge]!
  const b = vertices[(edge + 1) % vertices.length]!
  const bulge = a.arcBulge ?? 0.25
  const offset = (1 - bulge * bulge) / (4 * bulge)
  const center = { x: (a.x + b.x) / 2 - (b.y - a.y) * offset, y: (a.y + b.y) / 2 + (b.x - a.x) * offset }
  return { center, radius: distance(a, center), start: Math.atan2(a.y - center.y, a.x - center.x), sweep: 4 * Math.atan(bulge) }
}

function referencePoint(vertices: PathVertex[], edge: number, t: number): Point2D {
  const a = vertices[edge]!
  if (a.outgoing === 'arc' && Math.abs(a.arcBulge ?? 0.25) >= 1e-9) {
    const c = circle(vertices, edge)
    return { x: c.center.x + c.radius * Math.cos(c.start + c.sweep * t), y: c.center.y + c.radius * Math.sin(c.start + c.sweep * t) }
  }
  const value = (axis: 'x' | 'y') => power(vertices, edge, axis).reduceRight((sum, c) => sum * t + c, 0)
  return { x: value('x'), y: value('y') }
}

function area(vertices: PathVertex[]): number {
  let sum = 0
  for (let edge = 0; edge < vertices.length; edge++) {
    const a = vertices[edge]!
    const b = vertices[(edge + 1) % vertices.length]!
    if (a.outgoing === 'arc' && Math.abs(a.arcBulge ?? 0.25) >= 1e-9) {
      const c = circle(vertices, edge)
      sum += c.center.x * (b.y - a.y) - c.center.y * (b.x - a.x) + c.radius ** 2 * c.sweep
    } else {
      const x = power(vertices, edge, 'x')
      const y = power(vertices, edge, 'y')
      for (let i = 0; i < x.length; i++) {
        for (let j = 1; j < y.length; j++) sum += (x[i]! * j * y[j]! - y[i]! * j * x[j]!) / (i + j)
      }
    }
  }
  return sum / 2
}

function requireSplit(piece: PatternPiece, a: Point2D, b: Point2D) {
  const result = splitPatternPieceBySegment(piece, a, b)
  expect(result).not.toBeNull()
  const children = result!
  for (const child of children) {
    expect(child.vertices.length).toBeGreaterThanOrEqual(3)
    expect(Math.sign(area(child.vertices))).toBe(Math.sign(area(piece.vertices)))
    expect(Math.abs(area(child.vertices))).toBeGreaterThan(1e-9)
    expect(child.id).toBe(piece.id)
    expect(child.name).toBe(piece.name)
    const end = child.vertices[child.vertices.length - 1]!
    expect(end.outgoing).toBe('line')
    expect(end.handleOut).toBeUndefined()
    expect(end.arcBulge).toBeUndefined()
    expect(child.vertices[0]!.handleIn).toBeUndefined()
    expect(child.edgeSeamAllowances?.some((s) => s.edgeIndex === child.vertices.length - 1)).toBeFalsy()
    for (const hit of [child.vertices[0]!, end]) {
      expect(Math.abs((b.x - a.x) * (hit.y - a.y) - (b.y - a.y) * (hit.x - a.x)) / distance(a, b)).toBeLessThan(1e-7)
    }
  }
  expect(area(children[0].vertices) + area(children[1].vertices)).toBeCloseTo(area(piece.vertices), 8)
  return children
}

function expectSubedge(vertices: PathVertex[], edge: number, original: PathVertex[], source: number, start: number, end: number) {
  for (let i = 0; i <= 20; i++) {
    expect(distance(referencePoint(vertices, edge, i / 20), referencePoint(original, source, start + (end - start) * i / 20))).toBeLessThan(1e-8)
  }
}

function freezeDeep(value: unknown): void {
  if (!value || typeof value !== 'object') return
  for (const child of Object.values(value)) freezeDeep(child)
  Object.freeze(value)
}

describe('segmentIntersection', () => {
  it('retains the public line intersection and endpoint behavior', () => {
    expect(segmentIntersection({ x: 0, y: 0 }, { x: 2, y: 2 }, { x: 0, y: 2 }, { x: 2, y: 0 })).toEqual({ x: 1, y: 1 })
    expect(segmentIntersection({ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 2 })).toEqual({ x: 2, y: 0 })
    expect(segmentIntersection({ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 1, y: 0 }, { x: 3, y: 0 })).toBeNull()
    expect(segmentIntersection({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: -1 }, { x: 2, y: 1 })).toBeNull()
  })
})

describe('splitPolygonBySegment', () => {
  it('splits a rectangle vertically without moving either child', () => {
    const result = splitPolygonBySegment(rectangle, { x: 5, y: -1 }, { x: 5, y: 11 })!
    expect(result).not.toBeNull()
    expect(result.map(area)).toEqual([50, 50])
    expect(result.flat().every((v) => v.x >= 0 && v.x <= 10 && v.y >= 0 && v.y <= 10)).toBe(true)
  })

  it('deduplicates original vertices including the closing vertex', () => {
    const result = splitPolygonBySegment(rectangle, { x: 0, y: 0 }, { x: 10, y: 10 })!
    expect(result.map(area)).toEqual([50, 50])
    expect(result.map((p) => p.length)).toEqual([3, 3])
  })
})

describe('splitPatternPieceBySegment: preserved curves', () => {
  it.each(['quadratic', 'cubic'] as const)('locates an off-grid %s intersection and preserves both parameter intervals', (mode) => {
    const vertices: PathVertex[] = [
      { x: 0, y: 0, outgoing: mode, handleOut: { x: mode === 'quadratic' ? 4 : 2, y: -9 } },
      { x: 12, y: 0, handleIn: { x: 10, y: -5 } }, { x: 12, y: 10 }, { x: 0, y: 10 },
    ]
    const t = 0.38123456789
    const hit = referencePoint(vertices, 0, t)
    const children = requireSplit(makePiece(vertices), { x: hit.x, y: -20 }, { x: hit.x, y: 20 })
    expect(distance(children[0].vertices[0]!, hit)).toBeLessThan(1e-8)
    let curvedEdges = 0
    for (const child of children) {
      child.vertices.forEach((v, edge) => {
        if (v.outgoing !== mode) return
        curvedEdges++
        const start = v.x < 1e-8 ? 0 : t
        expectSubedge(child.vertices, edge, vertices, 0, start, start === 0 ? t : 1)
      })
    }
    expect(curvedEdges).toBe(2)
  })

  it.each([false, true])('handles two hits on one quadratic, including a closing edge (%s)', (closing) => {
    const base: PathVertex[] = [
      { x: 0, y: 0, outgoing: 'quadratic', handleOut: { x: 5, y: -10 } },
      { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 },
    ]
    const vertices = closing ? [...base.slice(1), base[0]!] : base
    const piece = { ...makePiece(vertices), edgeSeamAllowances: [{ edgeIndex: closing ? 3 : 0, valueCm: 2.5 }] }
    const children = requireSplit(piece, { x: -1, y: -3.2 }, { x: 11, y: -3.2 })
    const cap = children.find((c) => c.vertices.length === 3)!
    expect(area(base)).toBeCloseTo(100 + 100 / 3, 10)
    expect(area(cap.vertices)).toBeCloseTo(7.2, 10)
    expect(cap.edgeSeamAllowances).toEqual([{ edgeIndex: 0, valueCm: 2.5 }, { edgeIndex: 1, valueCm: 2.5 }])
    for (const child of children) {
      child.vertices.forEach((v, edge) => {
        if (v.outgoing !== 'quadratic') return
        const end = child.vertices[(edge + 1) % child.vertices.length]!
        expectSubedge(child.vertices, edge, base, 0, v.x / 10, end.x / 10)
      })
    }
  })

  it('retains two roots on one genuinely cubic edge, not just the first edge hit', () => {
    // y(t) = 20(t - .2)(t - .8)(t + .5), x(t) = 10t.
    const vertices: PathVertex[] = [
      { x: 0, y: 1.6, outgoing: 'cubic', handleOut: { x: 10 / 3, y: 1.6 - 6.8 / 3 } },
      { x: 10, y: 4.8, handleIn: { x: 20 / 3, y: 1.6 - 13.6 / 3 - 10 / 3 } },
      { x: 10, y: 10 }, { x: 0, y: 10 },
    ]
    const children = requireSplit(makePiece(vertices), { x: -1, y: 0 }, { x: 11, y: 0 })
    for (const child of children) {
      child.vertices.forEach((v, edge) => {
        if (v.outgoing !== 'cubic') return
        const end = child.vertices[(edge + 1) % child.vertices.length]!
        expectSubedge(child.vertices, edge, vertices, 0, v.x / 10, end.x / 10)
      })
    }
    const cutXs = children[0].vertices.filter((v) => Math.abs(v.y) < 1e-8).map((v) => v.x).sort((a, b) => a - b)
    expect(cutXs[0]).toBeCloseTo(2, 8)
    expect(cutXs[cutXs.length - 1]).toBeCloseTo(8, 8)
  })

  it('resolves a near-tangent cap far narrower than a flattening sample interval', () => {
    const vertices: PathVertex[] = [{ x: 0, y: 0, outgoing: 'quadratic', handleOut: { x: 5, y: -10 } }, ...rectangle.slice(1)]
    const height = 1e-5
    const children = requireSplit(makePiece(vertices), { x: -1, y: -5 + height }, { x: 11, y: -5 + height })
    const cap = children.find((c) => c.vertices.length === 3)!
    const halfWidth = Math.sqrt(5 * height)
    expect(cap.vertices[0]!.x).toBeCloseTo(5 - halfWidth, 8)
    expect(cap.vertices[2]!.x).toBeCloseTo(5 + halfWidth, 8)
    expect(area(cap.vertices)).toBeCloseTo(4 / 3 * height * halfWidth, 12)
  })

  it.each([0.3, 1, 2, -0.3, -1, -2])('preserves circle center, radius and directed sweep for bulge %s', (bulge) => {
    const vertices: PathVertex[] = [
      { x: 0, y: 0, outgoing: 'arc', arcBulge: bulge },
      { x: 10, y: 0 }, { x: 10, y: Math.sign(bulge) * 20 }, { x: 0, y: Math.sign(bulge) * 20 },
    ]
    const children = requireSplit(makePiece(vertices), { x: 5, y: -30 }, { x: 5, y: 30 })
    const original = circle(vertices, 0)
    expect(distance(children[0].vertices[0]!, { x: 5, y: -5 * bulge })).toBeLessThan(1e-8)
    let totalSweep = 0
    for (const child of children) {
      child.vertices.forEach((v, edge) => {
        if (v.outgoing !== 'arc') return
        const c = circle(child.vertices, edge)
        expect(distance(c.center, original.center)).toBeLessThan(1e-8)
        expect(c.radius).toBeCloseTo(original.radius, 9)
        totalSweep += c.sweep
        const start = distance(v, vertices[0]!) < 1e-8 ? 0 : 0.5
        expectSubedge(child.vertices, edge, vertices, 0, start, start + 0.5)
      })
    }
    expect(totalSweep).toBeCloseTo(original.sweep, 10)
  })

  it('subdivides a two-vertex circular cap exactly and can cut that cap again', () => {
    const vertices: PathVertex[] = [{ x: 0, y: 0, outgoing: 'arc', arcBulge: 1 }, ...rectangle.slice(1)]
    const children = requireSplit(makePiece(vertices), { x: -1, y: -2 }, { x: 11, y: -2 })
    const cap = children.find((p) => p.vertices.length === 3)!
    expect(area(cap.vertices)).toBeCloseTo(25 * Math.acos(2 / 5) - 2 * Math.sqrt(21), 8)
    for (const child of children) {
      child.vertices.forEach((v, i) => {
        if (v.outgoing !== 'arc') return
        const c = circle(child.vertices, i)
        expect(distance(c.center, { x: 5, y: 0 })).toBeLessThan(1e-8)
        expect(c.radius).toBeCloseTo(5, 9)
      })
    }
    requireSplit(cap, { x: 5, y: -6 }, { x: 5, y: -1 })
  })

  it('supports a two-anchor curved input without returning two-anchor children', () => {
    const piece = makePiece([{ x: 0, y: 0, outgoing: 'arc', arcBulge: 1 }, { x: 10, y: 0, outgoing: 'arc', arcBulge: 1 }])
    expect(area(piece.vertices)).toBeCloseTo(25 * Math.PI, 9)
    const children = requireSplit(piece, { x: -1, y: 0 }, { x: 11, y: 0 })
    children.forEach((p) => expect(area(p.vertices)).toBeCloseTo(25 * Math.PI / 2, 9))
  })

  it('preserves a major arc under rotated, reversed, off-center cuts', () => {
    const original: PathVertex[] = [{ x: 0, y: 0, outgoing: 'arc', arcBulge: 2 }, ...rectangle.slice(1)]
    const rotation = 2.39
    const transform = (p: Point2D) => ({ x: 32 + p.x * Math.cos(rotation) - p.y * Math.sin(rotation), y: -19 + p.x * Math.sin(rotation) + p.y * Math.cos(rotation) })
    const vertices = original.map((v) => ({ ...v, ...transform(v) }))
    const expected = circle(vertices, 0)
    for (let sample = 1; sample <= 12; sample++) {
      const x = sample * 10 / 13
      const endpoints = [transform({ x, y: -20 }), transform({ x, y: 20 })]
      if (sample % 2 === 0) endpoints.reverse()
      const children = requireSplit(makePiece(vertices), endpoints[0]!, endpoints[1]!)
      for (const child of children) {
        child.vertices.forEach((v, edge) => {
          if (v.outgoing !== 'arc') return
          const c = circle(child.vertices, edge)
          expect(distance(c.center, expected.center)).toBeLessThan(1e-8)
          expect(c.radius).toBeCloseTo(expected.radius, 8)
          for (let t = 0; t <= 1; t += 0.125) {
            expect(distance(referencePoint(child.vertices, edge, t), expected.center)).toBeCloseTo(expected.radius, 8)
          }
        })
      }
    }
  })

  it('materializes every spline before changing adjacency, including untouched edges', () => {
    const vertices = rectangle.map((v) => ({ ...v, outgoing: 'spline' as const }))
    const piece = { ...makePiece(vertices), edgeSeamAllowances: vertices.map((_, edgeIndex) => ({ edgeIndex, valueCm: 10 + edgeIndex })) }
    const children = requireSplit(piece, { x: 5, y: -10 }, { x: 5, y: 20 })
    expect(area(vertices)).toBeCloseTo(410 / 3, 9)
    for (const child of children) {
      expect(child.vertices.some((v) => v.outgoing === 'spline')).toBe(false)
      for (const seam of child.edgeSeamAllowances!) {
        const source = seam.valueCm - 10
        const a = child.vertices[seam.edgeIndex]!
        const b = child.vertices[(seam.edgeIndex + 1) % child.vertices.length]!
        const start = distance(a, referencePoint(vertices, source, 0)) < 1e-8 ? 0 : 0.5
        const end = distance(b, referencePoint(vertices, source, 1)) < 1e-8 ? 1 : 0.5
        expect(child.vertices[seam.edgeIndex]!.outgoing).toBe('cubic')
        expectSubedge(child.vertices, seam.edgeIndex, vertices, source, start, end)
      }
    }
  })

  it('preserves incoming handles on an original hit vertex adjacent to a spline', () => {
    const vertices: PathVertex[] = [
      { x: 0, y: 0, outgoing: 'cubic', handleOut: { x: 3, y: -2 } },
      { x: 10, y: 0, handleIn: { x: 8, y: -3 }, outgoing: 'spline' },
      { x: 10, y: 10 }, { x: 0, y: 10 },
    ]
    const children = requireSplit(makePiece(vertices), { x: -1, y: 11 }, { x: 11, y: -1 })
    const cubic = children.flatMap((p) => p.vertices.map((v, i) => ({ p, v, i }))).find(({ v }) => v.x === 0 && v.y === 0)!
    expectSubedge(cubic.p.vertices, cubic.i, vertices, 0, 0, 1)
    const spline = children.flatMap((p) => p.vertices.map((v, i) => ({ p, v, i }))).find(({ v }) => v.x === 10 && v.y === 0 && v.outgoing === 'cubic')!
    expectSubedge(spline.p.vertices, spline.i, vertices, 1, 0, 1)
  })
})

describe('splitPatternPieceBySegment: metadata and ownership', () => {
  it('inherits original per-edge overrides only, including zero; leaves the cut at piece/global default', () => {
    const piece: PatternPiece = {
      ...makePiece(rectangle), defaultSeamAllowance: 1.25, grainAngle: 37,
      edgeSeamAllowances: [{ edgeIndex: 0, valueCm: 2 }, { edgeIndex: 1, valueCm: 0 }, { edgeIndex: 2, valueCm: 3 }],
    }
    const children = requireSplit(piece, { x: 5, y: -1 }, { x: 5, y: 11 })
    expect(children[0].edgeSeamAllowances).toEqual([{ edgeIndex: 0, valueCm: 2 }, { edgeIndex: 1, valueCm: 0 }, { edgeIndex: 2, valueCm: 3 }])
    expect(children[1].edgeSeamAllowances).toEqual([{ edgeIndex: 0, valueCm: 3 }, { edgeIndex: 2, valueCm: 2 }])
    children.forEach((child) => {
      expect(child.defaultSeamAllowance).toBe(1.25)
      expect(child.grainAngle).toBe(37)
    })
    const globalDefault = requireSplit(makePiece(rectangle), { x: 5, y: -1 }, { x: 5, y: 11 })
    globalDefault.forEach((child) => {
      expect(child.defaultSeamAllowance).toBeUndefined()
      expect(child.edgeSeamAllowances).toBeUndefined()
    })
  })

  it('keeps structure points in their actual curved child, shares cut-boundary points and preserves bindings', () => {
    const vertices: PathVertex[] = [{ x: 0, y: 0, outgoing: 'quadratic', handleOut: { x: 5, y: -10 }, structurePointId: 'anchor' }, ...rectangle.slice(1)]
    const piece: PatternPiece = {
      ...makePiece(vertices),
      structurePoints: [
        { id: 'anchor', label: 'Origin', x: 0, y: 0, locked: true, formulaId: 'waist' },
        { id: 'cap', label: 'Cap interior', x: 5, y: -4 },
        { id: 'body', label: 'Body interior', x: 5, y: 5 },
        { id: 'cut', label: 'Cut boundary', x: 5, y: -3.2 },
        { id: 'curve', label: 'Curve boundary', x: 5, y: -5 },
        { id: 'outside', label: 'Outside', x: 5, y: -6 },
        { id: 'outside-line', label: 'On boundary extension', x: 20, y: 10 },
      ],
    }
    const children = requireSplit(piece, { x: -1, y: -3.2 }, { x: 11, y: -3.2 })
    const cap = children.find((c) => c.vertices.length === 3)!
    const body = children.find((c) => c !== cap)!
    expect(cap.structurePoints!.map((p) => p.id)).toEqual(['cap', 'cut', 'curve'])
    expect(body.structurePoints!.map((p) => p.id)).toEqual(['anchor', 'body', 'cut'])
    expect(body.vertices.find((v) => v.structurePointId === 'anchor')).toMatchObject({ x: 0, y: 0 })
    expect(body.structurePoints![0]).toEqual(piece.structurePoints![0])
  })

  it('retains bindings on shared original cut vertices in both children', () => {
    const piece: PatternPiece = {
      ...makePiece(rectangle.map((p, i) => ({ ...p, structurePointId: `p${i}` }))),
      structurePoints: rectangle.map((p, i) => ({ ...p, id: `p${i}`, label: `Point ${i}` })),
    }
    const children = requireSplit(piece, { x: 0, y: 0 }, { x: 10, y: 10 })
    for (const child of children) {
      expect(child.vertices.filter((v) => v.structurePointId === 'p0' || v.structurePointId === 'p2')).toHaveLength(2)
      expect(child.structurePoints!.map((p) => p.id).sort()).toEqual(child.vertices.map((v) => v.structurePointId).sort())
    }
  })

  it('does not mutate frozen input or share mutable handles, metadata or boundary points', () => {
    const piece: PatternPiece = {
      ...makePiece([{ x: 0, y: 0, outgoing: 'cubic', handleOut: { x: 2, y: -4 } }, { x: 10, y: 0, handleIn: { x: 8, y: -4 } }, ...rectangle.slice(2)]),
      structurePoints: [{ id: 'shared', label: 'Shared', x: 5, y: 0 }],
      edgeSeamAllowances: [{ edgeIndex: 0, valueCm: 2 }],
    }
    const snapshot = JSON.stringify(piece)
    freezeDeep(piece)
    const a = Object.freeze({ x: 5, y: -10 })
    const b = Object.freeze({ x: 5, y: 20 })
    const children = requireSplit(piece, a, b)
    expect(JSON.stringify(piece)).toBe(snapshot)
    const otherSnapshot = JSON.stringify(children[1])
    children[0].vertices[0]!.handleOut!.x += 1
    children[0].structurePoints![0]!.x += 1
    children[0].edgeSeamAllowances![0]!.valueCm += 1
    expect(JSON.stringify(children[1])).toBe(otherSnapshot)
    expect(JSON.stringify(piece)).toBe(snapshot)
  })

  it('is invariant under a rotated cut and translated control handles, without translating outputs', () => {
    const angle = 0.731
    const transform = (p: Point2D): Point2D => ({ x: 123.456 + p.x * Math.cos(angle) - p.y * Math.sin(angle), y: -82.345 + p.x * Math.sin(angle) + p.y * Math.cos(angle) })
    const base: PathVertex[] = [{ x: 0, y: 0, outgoing: 'quadratic', handleOut: { x: 5, y: -10 } }, ...rectangle.slice(1)]
    const vertices = base.map((v) => ({ ...v, ...transform(v), ...(v.handleOut ? { handleOut: transform(v.handleOut) } : {}) }))
    const result = requireSplit(makePiece(vertices), transform({ x: -1, y: -3.2 }), transform({ x: 11, y: -3.2 }))
    const cap = result.find((p) => p.vertices.length === 3)!
    expect(distance(cap.vertices[0]!, transform({ x: 2, y: -3.2 }))).toBeLessThan(1e-7)
    expect(area(cap.vertices)).toBeCloseTo(7.2, 8)
  })
})

describe('splitPatternPieceBySegment: safe rejection and finite segments', () => {
  const concave: PathVertex[] = [
    { x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 7, y: 10 },
    { x: 7, y: 3 }, { x: 3, y: 3 }, { x: 3, y: 10 }, { x: 0, y: 10 },
  ]

  it.each([
    [{ x: 5, y: 5 }, { x: 5, y: 5 }],
    [{ x: 5, y: 2 }, { x: 5, y: 8 }],
    [{ x: 5, y: -2 }, { x: 5, y: 5 }],
    [{ x: 20, y: -2 }, { x: 20, y: 12 }],
    [{ x: -1, y: 0 }, { x: 11, y: 0 }],
    [{ x: -1, y: 1 }, { x: 1, y: -1 }],
    [{ x: NaN, y: 0 }, { x: 1, y: 1 }],
    [{ x: 0, y: 0 }, { x: Infinity, y: 1 }],
  ])('rejects zero length, no/tiny reach, overlap, vertex tangency and nonfinite input: %j to %j', (a, b) => {
    expect(splitPatternPieceBySegment(makePiece(rectangle), a, b)).toBeNull()
  })

  it('rejects more than two crossings instead of silently choosing the first pair', () => {
    expect(splitPatternPieceBySegment(makePiece(concave), { x: -1, y: 5 }, { x: 11, y: 5 })).toBeNull()
    expect(splitPolygonBySegment(concave, { x: -1, y: 5 }, { x: 11, y: 5 })).toBeNull()
  })

  it('accepts a finite segment crossing only one arm even if the infinite line crosses four times', () => {
    const children = requireSplit(makePiece(concave), { x: -1, y: 5 }, { x: 4, y: 5 })
    expect(Math.min(...children.map((p) => area(p.vertices)))).toBeCloseTo(15, 9)
  })

  it('assigns concave structure points by containment, not by side of the infinite cut line', () => {
    const piece: PatternPiece = { ...makePiece(concave), structurePoints: [
      { id: 'left', label: 'Left arm', x: 1, y: 8 },
      { id: 'right', label: 'Right arm', x: 9, y: 8 },
      { id: 'bottom', label: 'Bottom', x: 1, y: 2 },
      { id: 'notch', label: 'Outside notch', x: 5, y: 8 },
      { id: 'cut', label: 'Shared', x: 2, y: 5 },
    ] }
    const children = requireSplit(piece, { x: -1, y: 5 }, { x: 4, y: 5 })
    const cap = children.find((p) => Math.abs(area(p.vertices) - 15) < 1e-8)!
    const body = children.find((p) => p !== cap)!
    expect(cap.structurePoints!.map((p) => p.id)).toEqual(['left', 'cut'])
    expect(body.structurePoints!.map((p) => p.id)).toEqual(['right', 'bottom', 'cut'])
  })

  it('rejects two crossings whose connecting chord is outside a concave piece', () => {
    expect(splitPatternPieceBySegment(makePiece(concave), { x: 2, y: 5 }, { x: 8, y: 5 })).toBeNull()
  })

  it('finds all three cubic roots on one edge, while honoring finite cut endpoints', () => {
    const vertices: PathVertex[] = [
      { x: 0, y: -8, outgoing: 'cubic', handleOut: { x: 10 / 3, y: 14 } },
      { x: 10, y: 8, handleIn: { x: 20 / 3, y: -14 } },
      { x: 15, y: 8 }, { x: 15, y: -8 },
    ]
    expect(splitPatternPieceBySegment(makePiece(vertices), { x: -1, y: 0 }, { x: 16, y: 0 })).toBeNull()
    expect(splitPatternPieceBySegment(makePiece(vertices), { x: -1, y: 0 }, { x: 9, y: 0 })).toBeNull()
    requireSplit(makePiece(vertices), { x: 1, y: 0 }, { x: 6, y: 0 })
  })

  it('rejects a tangent contact even in addition to two transverse intersections', () => {
    const vertices: PathVertex[] = [rectangle[0]!, rectangle[1]!, { x: 10, y: 10, outgoing: 'quadratic', handleOut: { x: 5, y: 0 } }, rectangle[3]!]
    expect(splitPatternPieceBySegment(makePiece(vertices), { x: -1, y: 5 }, { x: 11, y: 5 })).toBeNull()
  })

  it.each(['quadratic', 'cubic', 'arc'] as const)('rejects tangency to a %s edge', (outgoing) => {
    const vertices: PathVertex[] = [
      { x: 0, y: 0, outgoing, handleOut: { x: outgoing === 'quadratic' ? 5 : 10 / 3, y: outgoing === 'quadratic' ? -10 : -20 / 3 }, arcBulge: 1 },
      { x: 10, y: 0, handleIn: { x: 20 / 3, y: -20 / 3 } }, ...rectangle.slice(2),
    ]
    expect(splitPatternPieceBySegment(makePiece(vertices), { x: -1, y: -5 }, { x: 11, y: -5 })).toBeNull()
  })

  it('rejects a stationary inflection tangent instead of producing numerically ambiguous slivers', () => {
    const vertices: PathVertex[] = [
      { x: 0, y: -1, outgoing: 'cubic', handleOut: { x: 10 / 3, y: 1 } },
      { x: 10, y: 1, handleIn: { x: 20 / 3, y: -1 } }, { x: 15, y: 1 }, { x: 15, y: -1 },
    ]
    expect(splitPatternPieceBySegment(makePiece(vertices), { x: -1, y: 0 }, { x: 16, y: 0 })).toBeNull()
  })

  it('rejects overlap with a collinear Bézier rather than treating it as isolated roots', () => {
    const vertices: PathVertex[] = [{ x: 0, y: 0, outgoing: 'cubic', handleOut: { x: -5, y: 0 } }, { x: 10, y: 0, handleIn: { x: 15, y: 0 } }, ...rectangle.slice(2)]
    expect(splitPatternPieceBySegment(makePiece(vertices), { x: 2, y: 0 }, { x: 8, y: 0 })).toBeNull()
  })

  it('does not reject collinear edges lying outside the finite segment', () => {
    const vertices: PathVertex[] = [
      { x: 0, y: 0 }, { x: 12, y: 0 }, { x: 12, y: 10 }, { x: 10, y: 10 },
      { x: 10, y: 5 }, { x: 8, y: 5 }, { x: 8, y: 10 }, { x: 6, y: 10 },
      { x: 6, y: 3 }, { x: 3, y: 3 }, { x: 3, y: 10 }, { x: 0, y: 10 },
    ]
    const children = requireSplit(makePiece(vertices), { x: -1, y: 5 }, { x: 4, y: 5 })
    expect(Math.min(...children.map((p) => area(p.vertices)))).toBeCloseTo(15, 9)
  })
})
