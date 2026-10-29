import { describe, expect, it } from 'vitest'
import {
  convertDraftEntitiesToPieces,
  createArcEntity,
  createCircleEntity,
  createLineEntity,
  createPolylineEntity,
  DEFAULT_LAYER_IDS,
  draftEntityToPatternPiece,
  draftToPieceFailureMessage,
  tryJoinDraftEntitiesToClosedPath,
} from '../index.js'
import type { CurveMode, PathVertex, Point2D } from '../types.js'
import { circleToPathVertices, DEFAULT_CIRCLE_SEGMENTS, reverseOpenPath } from './draft-to-piece.js'

const curveModes = ['cubic', 'quadratic', 'arc', 'spline'] as const
const connections = ['tail-head', 'tail-tail', 'head-tail', 'head-head'] as const
type Connection = typeof connections[number]
const parameters = [0, 0.13, 0.37, 0.5, 0.79, 1]

function freeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freeze)
    Object.freeze(value)
  }
  return value
}

function expectPoint(actual: Point2D, expected: Point2D): void {
  expect(actual.x).toBeCloseTo(expected.x, 10)
  expect(actual.y).toBeCloseTo(expected.y, 10)
}

// 独立数学 oracle：不调用生产代码的采样、反向或分割函数生成期望值。
function bezier(points: Point2D[], t: number): Point2D {
  if (points.length === 1) return points[0]!
  return bezier(points.slice(1).map((p, i) => ({
    x: (1 - t) * points[i]!.x + t * p.x,
    y: (1 - t) * points[i]!.y + t * p.y,
  })), t)
}

function edgePoint(vertices: PathVertex[], index: number, t: number, closed = true): Point2D {
  const n = vertices.length
  const at = (i: number) => vertices[closed ? (i + n) % n : Math.max(0, Math.min(n - 1, i))]!
  const from = at(index)
  const to = at(index + 1)
  if (from.outgoing === 'cubic') {
    return bezier([from, from.handleOut ?? from, to.handleIn ?? to, to], t)
  }
  if (from.outgoing === 'quadratic') {
    return bezier([from, from.handleOut ?? bezier([from, to], 0.5), to], t)
  }
  if (from.outgoing === 'spline') {
    const prev = at(index - 1)
    const next = at(index + 2)
    const h00 = 2 * t ** 3 - 3 * t ** 2 + 1
    const h10 = t ** 3 - 2 * t ** 2 + t
    const h01 = -2 * t ** 3 + 3 * t ** 2
    const h11 = t ** 3 - t ** 2
    return {
      x: h00 * from.x + h10 * (to.x - prev.x) / 2 + h01 * to.x + h11 * (next.x - from.x) / 2,
      y: h00 * from.y + h10 * (to.y - prev.y) / 2 + h01 * to.y + h11 * (next.y - from.y) / 2,
    }
  }
  if (from.outgoing === 'arc') {
    const bulge = from.arcBulge ?? 0.25
    if (Math.abs(bulge) > 1e-12) {
      const dx = to.x - from.x
      const dy = to.y - from.y
      const offset = (1 - bulge * bulge) / (4 * bulge)
      const center = { x: (from.x + to.x) / 2 - dy * offset, y: (from.y + to.y) / 2 + dx * offset }
      const radius = Math.hypot(from.x - center.x, from.y - center.y)
      const angle = Math.atan2(from.y - center.y, from.x - center.x) + 4 * Math.atan(bulge) * t
      return { x: center.x + radius * Math.cos(angle), y: center.y + radius * Math.sin(angle) }
    }
  }
  return bezier([from, to], t)
}

function expectPathEdges(actual: PathVertex[], original: PathVertex[], reversed = false, closed = false): void {
  const count = closed ? original.length : original.length - 1
  for (let edge = 0; edge < count; edge++) {
    const start = original[(edge + (reversed ? 1 : 0)) % original.length]!
    const index = actual.findIndex((v) => Math.hypot(v.x - start.x, v.y - start.y) < 1e-9)
    expect(index).toBeGreaterThanOrEqual(0)
    for (const t of parameters) {
      expectPoint(edgePoint(actual, index, t), edgePoint(original, edge, reversed ? 1 - t : t, closed))
    }
  }
}

function curvePath(mode: CurveMode): PathVertex[] {
  return [
    {
      x: 0, y: 0, outgoing: mode, structurePointId: 'start',
      ...(mode === 'cubic' || mode === 'quadratic' ? { handleOut: { x: 2, y: 8 } } : {}),
      ...(mode === 'arc' ? { arcBulge: 0.35 } : {}),
    },
    {
      x: 8, y: 3, outgoing: mode,
      ...(mode === 'cubic' ? { handleIn: { x: 6, y: 7 } } : {}),
      ...(mode === 'cubic' || mode === 'quadratic' ? { handleOut: { x: 12, y: -3 } } : {}),
      ...(mode === 'arc' ? { arcBulge: -0.6 } : {}),
    },
    { x: 17, y: 1, ...(mode === 'cubic' ? { handleIn: { x: 14, y: 6 } } : {}) },
  ]
}

function polyline(vertices: PathVertex[], closed = false) {
  return createPolylineEntity(vertices, closed, DEFAULT_LAYER_IDS.construction)
}

function joinFixture(mode: CurveMode, connection: Connection, gap = false) {
  const candidate = curvePath(mode)
  const atHead = connection.endsWith('head')
  const append = connection.startsWith('tail')
  const endpoint = atHead ? 0 : candidate.length - 1
  const meeting = candidate[endpoint]!
  const other = candidate[atHead ? candidate.length - 1 : 0]!
  const outside = { x: -10, y: 12 }
  const baseFrom = append ? outside : meeting
  const baseTo = append ? meeting : outside
  const base: PathVertex[] = [
    { x: baseFrom.x, y: baseFrom.y, outgoing: 'cubic', handleOut: { x: baseFrom.x + 1, y: baseFrom.y - 4 } },
    { x: baseTo.x, y: baseTo.y, handleIn: { x: baseTo.x - 1, y: baseTo.y - 4 } },
  ]
  const head = append ? outside : other
  const tail = append ? other : outside
  const closing: PathVertex[] = [
    { x: tail.x, y: tail.y, outgoing: 'line' },
    { x: 24, y: 22, outgoing: 'cubic', handleOut: { x: 3, y: 25 } },
    { x: head.x, y: head.y, handleIn: { x: head.x + 2, y: head.y + 3 } },
  ]
  const expected = structuredClone(candidate)
  if (gap) {
    // 只偏移输入端点；期望其关联控制点随吸附平移 (-0.12, +0.09)。
    meeting.x += 0.12
    meeting.y -= 0.09
    if (endpoint === 0) expected[0]!.handleOut = { x: 1.88, y: 8.09 }
    else if (mode === 'cubic') expected[2]!.handleIn = { x: 13.88, y: 6.09 }
    else expected[1]!.handleOut = { x: 11.88, y: -2.91 }
  }
  return {
    entities: freeze([polyline(base), polyline(candidate), polyline(closing)]),
    expected,
    base,
    closing,
    reversed: connection === 'tail-tail' || connection === 'head-head',
  }
}

describe('draftEntityToPatternPiece', () => {
  it('converts closed rectangle polyline to piece', () => {
    const rect = createPolylineEntity(
      [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 5 },
        { x: 0, y: 5 },
      ],
      true,
      DEFAULT_LAYER_IDS.construction,
    )
    const result = draftEntityToPatternPiece(rect, { name: '测试矩形' })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.piece.name).toBe('测试矩形')
    expect(result.piece.vertices).toHaveLength(4)
  })

  it('rejects open line', () => {
    const line = createLineEntity({ x: 0, y: 0 }, { x: 10, y: 0 }, DEFAULT_LAYER_IDS.construction)
    const result = draftEntityToPatternPiece(line)
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.reason).toBe('line-not-closed')
  })
})

describe('tryJoinDraftEntitiesToClosedPath', () => {
  it('joins four lines into a rectangle loop', () => {
    const lines = [
      createLineEntity({ x: 0, y: 0 }, { x: 10, y: 0 }, DEFAULT_LAYER_IDS.construction),
      createLineEntity({ x: 10, y: 0 }, { x: 10, y: 8 }, DEFAULT_LAYER_IDS.construction),
      createLineEntity({ x: 10, y: 8 }, { x: 0, y: 8 }, DEFAULT_LAYER_IDS.construction),
      createLineEntity({ x: 0, y: 8 }, { x: 0, y: 0 }, DEFAULT_LAYER_IDS.construction),
    ]
    const joined = tryJoinDraftEntitiesToClosedPath(lines)
    expect('vertices' in joined).toBe(true)
    if (!('vertices' in joined)) return
    expect(joined.vertices.length).toBe(4)
  })

  it('reports error when endpoints are not aligned', () => {
    const lines = [
      createLineEntity({ x: 0, y: 0 }, { x: 10, y: 0 }, DEFAULT_LAYER_IDS.construction),
      createLineEntity({ x: 10, y: 1 }, { x: 10, y: 8 }, DEFAULT_LAYER_IDS.construction),
    ]
    const joined = tryJoinDraftEntitiesToClosedPath(lines)
    expect('error' in joined).toBe(true)
  })
})

describe('convertDraftEntitiesToPieces', () => {
  it('converts joined lines as one piece', () => {
    const lines = [
      createLineEntity({ x: 0, y: 0 }, { x: 10, y: 0 }, DEFAULT_LAYER_IDS.construction),
      createLineEntity({ x: 10, y: 0 }, { x: 10, y: 8 }, DEFAULT_LAYER_IDS.construction),
      createLineEntity({ x: 10, y: 8 }, { x: 0, y: 8 }, DEFAULT_LAYER_IDS.construction),
      createLineEntity({ x: 0, y: 8 }, { x: 0, y: 0 }, DEFAULT_LAYER_IDS.construction),
    ]
    const batch = convertDraftEntitiesToPieces(lines)
    expect(batch.pieces).toHaveLength(1)
    expect(batch.convertedEntityIds).toHaveLength(4)
    expect(batch.skipped).toHaveLength(0)
  })

  it('returns join failure message for misaligned selection', () => {
    const lines = [
      createLineEntity({ x: 0, y: 0 }, { x: 10, y: 0 }, DEFAULT_LAYER_IDS.construction),
      createLineEntity({ x: 0, y: 5 }, { x: 10, y: 5 }, DEFAULT_LAYER_IDS.construction),
    ]
    const batch = convertDraftEntitiesToPieces(lines)
    expect(batch.pieces).toHaveLength(0)
    expect(batch.skipped.length).toBeGreaterThan(0)
    expect(draftToPieceFailureMessage(batch.skipped[0]!.reason, batch.skipped[0]!.message)).toMatch(
      /端点|闭合/,
    )
  })
})

describe('exact circles', () => {
  it.each([4, 8, 48])('uses %i circular arcs, not straight chords', (segments) => {
    const center = { x: 7, y: -11 }
    const radius = 6.25
    const entity = freeze(createCircleEntity(center, radius, DEFAULT_LAYER_IDS.construction))
    const result = draftEntityToPatternPiece(entity, segments === 4 ? undefined : { circleSegments: segments })
    expect(DEFAULT_CIRCLE_SEGMENTS).toBe(4)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.piece.vertices).toHaveLength(segments)
    result.piece.vertices.forEach((v, i) => {
      expect(v.outgoing).toBe('arc')
      expect(v.arcBulge).toBeCloseTo(Math.tan(Math.PI / (2 * segments)), 14)
      for (const t of parameters) {
        const point = edgePoint(result.piece.vertices, i, t)
        const angle = 2 * Math.PI * (i + t) / segments
        expectPoint(point, { x: center.x + radius * Math.cos(angle), y: center.y + radius * Math.sin(angle) })
        expect(Math.hypot(point.x - center.x, point.y - center.y)).toBeCloseTo(radius, 10)
      }
    })
  })

  it('keeps two semicircles exact when adding the minimum third piece vertex', () => {
    const center = { x: 3, y: 5 }
    expect(circleToPathVertices(center, 4, 2)).toHaveLength(2)
    const result = draftEntityToPatternPiece(createCircleEntity(center, 4, DEFAULT_LAYER_IDS.construction), { circleSegments: 2 })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.piece.vertices).toHaveLength(3)
    result.piece.vertices.forEach((_, i) => {
      for (const t of parameters) {
        const p = edgePoint(result.piece.vertices, i, t)
        expect(Math.hypot(p.x - center.x, p.y - center.y)).toBeCloseTo(4, 10)
      }
    })
  })
})

describe('reverseOpenPath preserves geometry', () => {
  it.each(curveModes)('reverses and double-reverses %s without mutating input', (mode) => {
    const input = freeze(curvePath(mode))
    const snapshot = structuredClone(input)
    const reversed = reverseOpenPath(input)
    expectPathEdges(reversed, input, true)
    expectPathEdges(reverseOpenPath(reversed), input)
    expect(reversed[reversed.length - 1]!.outgoing).toBeUndefined()
    expect(reversed[reversed.length - 1]!.structurePointId).toBe('start')
    expect(input).toEqual(snapshot)
    for (const v of reversed) {
      expect(input).not.toContain(v)
      if (v.handleOut) v.handleOut.x += 100
      if (v.handleIn) v.handleIn.y += 100
    }
    expect(input).toEqual(snapshot)
  })

  it('moves each mixed edge mode and its controls to the correct reversed vertex', () => {
    const input: PathVertex[] = freeze([
      { x: 0, y: 0, outgoing: 'cubic', handleOut: { x: 2, y: 6 } },
      { x: 8, y: 1, outgoing: 'quadratic', handleIn: { x: 5, y: 4 }, handleOut: { x: 10, y: -5 } },
      { x: 15, y: 3, outgoing: 'arc', arcBulge: 1.5 },
      { x: 21, y: 6, outgoing: 'spline' },
      { x: 25, y: 0, outgoing: 'line' },
      { x: 30, y: 1, outgoing: 'arc', arcBulge: 0.7 },
    ])
    const reversed = reverseOpenPath(input)
    expect(reversed.map((v) => v.outgoing)).toEqual(['line', 'cubic', 'arc', 'quadratic', 'cubic', undefined])
    expect(reversed[2]!.arcBulge).toBe(-1.5)
    expect(reversed[3]!.handleOut).toEqual({ x: 10, y: -5 })
    expect(reversed[4]!.handleOut).toEqual({ x: 5, y: 4 })
    expect(reversed[5]!.handleIn).toEqual({ x: 2, y: 6 })
    expectPathEdges(reversed, input, true)
  })

  it.each(['cubic', 'quadratic', 'arc'] as const)('preserves implicit %s controls', (mode) => {
    const input: PathVertex[] = [{ x: 0, y: 0, outgoing: mode }, { x: 7, y: 3 }]
    const reversed = reverseOpenPath(input)
    expectPathEdges(reversed, input, true)
    if (mode === 'arc') expect(reversed[0]!.arcBulge).toBe(-0.25)
  })

  it('clones empty and single-point paths', () => {
    expect(reverseOpenPath([])).toEqual([])
    const input = freeze([{ x: 1, y: 2, handleIn: { x: 3, y: 4 } }])
    const reversed = reverseOpenPath(input)
    expect(reversed).toEqual(input)
    expect(reversed[0]).not.toBe(input[0])
    expect(reversed[0]!.handleIn).not.toBe(input[0]!.handleIn)
  })
})

for (const mode of curveModes) {
  describe(`${mode} joins`, () => {
    it.each(connections)('preserves all edges and closing handles for %s', (connection) => {
      const fixture = joinFixture(mode, connection)
      const snapshot = structuredClone(fixture.entities)
      const joined = tryJoinDraftEntitiesToClosedPath(fixture.entities)
      expect('vertices' in joined).toBe(true)
      if (!('vertices' in joined)) return
      expect(joined.vertices).toHaveLength(5)
      expectPathEdges(joined.vertices, fixture.expected, fixture.reversed)
      expectPathEdges(joined.vertices, fixture.base)
      expectPathEdges(joined.vertices, fixture.closing)
      if (mode === 'spline') expect(joined.vertices.some((v) => v.outgoing === 'spline')).toBe(false)
      expect(fixture.entities).toEqual(snapshot)
    })
  })
}

for (const mode of ['cubic', 'quadratic'] as const) {
  describe(`${mode} endpoint alignment`, () => {
    it.each(connections)('translates only the snapped endpoint controls for %s', (connection) => {
      const fixture = joinFixture(mode, connection, true)
      const joined = tryJoinDraftEntitiesToClosedPath(fixture.entities, 0.2)
      expect('vertices' in joined).toBe(true)
      if (!('vertices' in joined)) return
      expectPathEdges(joined.vertices, fixture.expected, fixture.reversed)
      expectPathEdges(joined.vertices, fixture.base)
      expectPathEdges(joined.vertices, fixture.closing)
      expect('error' in tryJoinDraftEntitiesToClosedPath(fixture.entities, 0.1)).toBe(true)
    })
  })
}

describe('closing curved paths', () => {
  it.each(['single', 'multiple'] as const)('merges the translated closing handle without replacing the first outgoing edge (%s)', (kind) => {
    const input: PathVertex[] = [
      { x: 0, y: 0, outgoing: 'quadratic', handleOut: { x: 4, y: -4 }, handleIn: { x: 999, y: 999 } },
      { x: 10, y: 0, outgoing: 'line' },
      { x: 6, y: 9, outgoing: 'cubic', handleOut: { x: 2, y: 9 } },
      { x: 0.08, y: -0.06, handleIn: { x: -3, y: 2 }, outgoing: 'arc', arcBulge: 0.75 },
    ]
    const entities = freeze(kind === 'single'
      ? [polyline(input)]
      : [polyline(input.slice(0, 2)), polyline(input.slice(1))])
    const joined = tryJoinDraftEntitiesToClosedPath(entities)
    expect('vertices' in joined).toBe(true)
    if (!('vertices' in joined)) return
    const expected: PathVertex[] = [
      { x: 0, y: 0, outgoing: 'quadratic', handleOut: { x: 4, y: -4 }, handleIn: { x: -3.08, y: 2.06 } },
      { x: 10, y: 0, outgoing: 'line' },
      { x: 6, y: 9, outgoing: 'cubic', handleOut: { x: 2, y: 9 } },
    ]
    expectPoint(joined.vertices[0]!.handleIn!, expected[0]!.handleIn!)
    expectPathEdges(joined.vertices, expected, false, true)
    const batch = convertDraftEntitiesToPieces(entities)
    expect(batch.convertedEntityIds).toEqual(entities.map((e) => e.id))
    expect(batch.skipped).toEqual([])
    expectPathEdges(batch.pieces[0]!.vertices, expected, false, true)
  })

  it('translates a quadratic closing control stored on the penultimate vertex', () => {
    const input: PathVertex[] = [
      { x: 0, y: 0, outgoing: 'line' },
      { x: 10, y: 0, outgoing: 'line' },
      { x: 6, y: 9, outgoing: 'quadratic', handleOut: { x: -2, y: 6 } },
      { x: 0.08, y: -0.06 },
    ]
    const result = tryJoinDraftEntitiesToClosedPath(freeze([polyline(input)]))
    expect('vertices' in result).toBe(true)
    if (!('vertices' in result)) return
    expectPoint(result.vertices[2]!.handleOut!, { x: -2.08, y: 6.06 })
    for (const t of parameters) {
      expectPoint(edgePoint(result.vertices, 2, t), bezier([input[2]!, { x: -2.08, y: 6.06 }, input[0]!], t))
    }
  })

  it('drops an unused first incoming handle when the closing cubic has an implicit endpoint control', () => {
    const input: PathVertex[] = [
      { x: 0, y: 0, outgoing: 'line', handleIn: { x: 999, y: 999 } },
      { x: 10, y: 0, outgoing: 'line' },
      { x: 6, y: 9, outgoing: 'cubic', handleOut: { x: 2, y: 9 } },
      { x: 0, y: 0 },
    ]
    const joined = tryJoinDraftEntitiesToClosedPath(freeze([polyline(input)]))
    expect('vertices' in joined).toBe(true)
    if (!('vertices' in joined)) return
    expect(joined.vertices[0]!.handleIn).toBeUndefined()
    for (const t of parameters) {
      expectPoint(edgePoint(joined.vertices, 2, t), bezier([input[2]!, { x: 2, y: 9 }, input[0]!, input[0]!], t))
    }
  })

  it('splits a curved closing edge when the other edge of a two-vertex contour is straight', () => {
    const input: PathVertex[] = [
      { x: 0, y: 0, outgoing: 'line', handleIn: { x: 2, y: 6 } },
      { x: 10, y: 0, outgoing: 'cubic', handleOut: { x: 8, y: 6 } },
    ]
    const result = draftEntityToPatternPiece(freeze(polyline(input, true)))
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const actual = result.piece.vertices
    expect(actual).toHaveLength(3)
    for (const t of parameters) {
      expectPoint(edgePoint(actual, 0, t), edgePoint(input, 0, t))
      expectPoint(edgePoint(actual, 1, t), edgePoint(input, 1, t / 2))
      expectPoint(edgePoint(actual, 2, t), edgePoint(input, 1, (1 + t) / 2))
    }
  })

  it.each(curveModes)('preserves %s geometry in a directly converted closed polyline', (mode) => {
    const input = curvePath(mode)
    input[2]!.outgoing = 'line'
    const entity = freeze(polyline(input, true))
    const snapshot = structuredClone(entity)
    const result = draftEntityToPatternPiece(entity)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expectPathEdges(result.piece.vertices, input, false, true)
    if (result.piece.vertices[0]!.handleOut) result.piece.vertices[0]!.handleOut!.x += 100
    expect(entity).toEqual(snapshot)
  })
})

for (const mode of ['cubic', 'quadratic', 'arc'] as const) {
  describe(`two-vertex ${mode} contours`, () => {
    it.each(['closed', 'single', 'multiple'] as const)('adds an exact point rather than rejecting a curved lens (%s)', (source) => {
      const original: PathVertex[] = [
        { x: 0, y: 0, outgoing: mode, handleOut: { x: 2, y: -6 }, handleIn: { x: 2, y: 6 }, arcBulge: 1 },
        { x: 10, y: 0, outgoing: mode, handleOut: { x: 8, y: 6 }, handleIn: { x: 8, y: -6 }, arcBulge: 1 },
      ]
      const entities = freeze(source === 'closed'
        ? [polyline(original, true)]
        : source === 'single'
          ? [polyline([...original, original[0]!])]
          : [polyline(original), polyline([original[1]!, original[0]!])])
      const batch = convertDraftEntitiesToPieces(entities)
      expect(batch.skipped).toEqual([])
      expect(batch.convertedEntityIds).toEqual(entities.map((e) => e.id))
      expect(batch.pieces).toHaveLength(1)
      const actual = batch.pieces[0]!.vertices
      expect(actual).toHaveLength(3)
      for (const t of parameters) {
        expectPoint(edgePoint(actual, 0, t), edgePoint(original, 0, t / 2))
        expectPoint(edgePoint(actual, 1, t), edgePoint(original, 0, (1 + t) / 2))
        expectPoint(edgePoint(actual, 2, t), edgePoint(original, 1, t))
      }
    })
  })
}

describe('conversion failures retain their source entities', () => {
  it.each([{ vertices: [] }, { vertices: [{ x: 50, y: 50 }] }])('does not consume a malformed open polyline alongside a valid loop: $vertices', ({ vertices }) => {
    const rectangle = polyline([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 8 }, { x: 0, y: 8 }, { x: 0, y: 0 }])
    const invalid = polyline(vertices)
    const entities = freeze([rectangle, invalid])
    const batch = convertDraftEntitiesToPieces(entities)
    expect(batch.pieces).toEqual([])
    expect(batch.convertedEntityIds).toEqual([])
    expect(batch.skipped.map((s) => s.entityId)).toEqual(entities.map((e) => e.id))
  })

  it.each(['line', 'cubic', 'quadratic', 'arc', 'spline'] as const)('rejects a two-vertex zero-area %s loop', (mode) => {
    const input: PathVertex[] = [
      { x: 0, y: 0, outgoing: mode, arcBulge: 0 },
      { x: 10, y: 0, outgoing: 'line' },
    ]
    const batch = convertDraftEntitiesToPieces(freeze([polyline(input, true)]))
    expect(batch.pieces).toEqual([])
    expect(batch.convertedEntityIds).toEqual([])
    expect(batch.skipped).toHaveLength(1)
    expect('error' in tryJoinDraftEntitiesToClosedPath([polyline([...input, input[0]!])])).toBe(true)
  })

  it('rejects a curved loop whose area is below the piece threshold', () => {
    const entity = freeze(polyline([
      { x: 0, y: 0, outgoing: 'quadratic', handleOut: { x: 5, y: 1e-9 } },
      { x: 10, y: 0, outgoing: 'line' },
    ], true))
    const batch = convertDraftEntitiesToPieces([entity])
    expect(batch.pieces).toEqual([])
    expect(batch.convertedEntityIds).toEqual([])
    expect(batch.skipped.map((s) => s.entityId)).toEqual([entity.id])
  })

  it('skips disconnected lines, a degenerate closed contour and an unsupported ARC, but converts an independent circle', () => {
    const entities = freeze([
      createLineEntity({ x: 0, y: 0 }, { x: 10, y: 0 }, DEFAULT_LAYER_IDS.construction),
      createLineEntity({ x: 0, y: 5 }, { x: 10, y: 5 }, DEFAULT_LAYER_IDS.construction),
      polyline([{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 6, y: 0 }], true),
      createArcEntity({ x: 20, y: 20 }, 5, 0, Math.PI, DEFAULT_LAYER_IDS.construction),
      createCircleEntity({ x: 30, y: 30 }, 3, DEFAULT_LAYER_IDS.construction),
    ])
    const snapshot = structuredClone(entities)
    const batch = convertDraftEntitiesToPieces(entities)
    expect(batch.pieces).toHaveLength(1)
    expect(batch.convertedEntityIds).toEqual([entities[4]!.id])
    expect(batch.skipped.map((s) => s.entityId)).toEqual(entities.slice(0, 4).map((e) => e.id))
    expect(entities.filter((e) => !batch.convertedEntityIds.includes(e.id))).toEqual(snapshot.slice(0, 4))
    expect(entities).toEqual(snapshot)
  })
})
