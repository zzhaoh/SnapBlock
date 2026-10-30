import { ALL_BLOCKS } from '@snapblock/blocks'
import {
  DEFAULT_FABRICS, DEFAULT_MEASUREMENTS,
  buildPatternPieceViews, patternPiecesToDocument, findPolylineSelfIntersections,
  type CadEntity, type PathVertex, type PatternPiece, type Point2D, type PolylineEntity,
} from '@snapblock/core'
import DxfParser, {
  type IDxf, type IArcEntity, type ICircleEntity, type ILineEntity,
  type ILwpolylineEntity, type IPointEntity, type ITextEntity,
} from 'dxf-parser'
import { describe, expect, it } from 'vitest'
import { exportPatternDxf } from './dxf'

type Options = Parameters<typeof exportPatternDxf>[2]
const options: Options = { seamAllowance: 1, showSeamAllowance: false, showGrain: false, labelHeightCm: 1.1 }

function rectangle(overrides: Partial<PatternPiece> = {}): PatternPiece {
  return {
    id: 'piece', name: '前片',
    vertices: [{ x: 1, y: 2 }, { x: 11, y: 2 }, { x: 11, y: 12 }, { x: 1, y: 12 }],
    ...overrides,
  }
}

function draftPath(vertices: PathVertex[], closed = false): PolylineEntity {
  return { id: 'path', type: 'polyline', layerId: 'layer-construction', vertices, closed }
}

function parse(pieces: PatternPiece[] = [], drafts: CadEntity[] = [], overrides: Partial<Options> = {}): IDxf {
  const drawing = new DxfParser().parseSync(exportPatternDxf(pieces, drafts, { ...options, ...overrides }))
  if (!drawing) throw new Error('dxf-parser 未解析出文档')
  return drawing
}

type EntityTypes = {
  LWPOLYLINE: ILwpolylineEntity
  LINE: ILineEntity
  TEXT: ITextEntity
  CIRCLE: ICircleEntity
  ARC: IArcEntity
  POINT: IPointEntity
}

function entities<K extends keyof EntityTypes>(drawing: IDxf, type: K, layer?: string): EntityTypes[K][] {
  return drawing.entities.filter((entity) => entity.type === type && (layer === undefined || entity.layer === layer)) as EntityTypes[K][]
}

function only<K extends keyof EntityTypes>(drawing: IDxf, type: K, layer?: string): EntityTypes[K] {
  const matches = entities(drawing, type, layer)
  expect(matches, `${type} layer=${layer}`).toHaveLength(1)
  return matches[0]!
}

function expectPoint(actual: Point2D, expected: Point2D): void {
  expect(actual.x).toBeCloseTo(expected.x, 8)
  expect(actual.y).toBeCloseTo(expected.y, 8)
}

function bounds(points: Point2D[]): number[] {
  return [Math.min(...points.map((p) => p.x)), Math.min(...points.map((p) => p.y)),
    Math.max(...points.map((p) => p.x)), Math.max(...points.map((p) => p.y))]
}

// 独立 Bernstein / Catmull-Rom 公式，不调用 core 的采样或 DXF writer 的转换方法。
function bezier(points: Point2D[], t: number): Point2D {
  const u = 1 - t
  const weights = points.length === 3 ? [u * u, 2 * u * t, t * t] : [u ** 3, 3 * u * u * t, 3 * u * t * t, t ** 3]
  return points.reduce((sum, p, i) => ({ x: sum.x + p.x * weights[i]!, y: sum.y + p.y * weights[i]! }), { x: 0, y: 0 })
}

function catmull(p0: Point2D, p1: Point2D, p2: Point2D, p3: Point2D, t: number): Point2D {
  const at = (axis: keyof Point2D) => 0.5 * (2 * p1[axis] + (-p0[axis] + p2[axis]) * t
    + (2 * p0[axis] - 5 * p1[axis] + 4 * p2[axis] - p3[axis]) * t ** 2
    + (-p0[axis] + 3 * p1[axis] - 3 * p2[axis] + p3[axis]) * t ** 3)
  return { x: at('x'), y: at('y') }
}

function expectCurve(polyline: ILwpolylineEntity, sample: (t: number) => Point2D): void {
  expect(polyline.vertices.length).toBeGreaterThan(1)
  expect(polyline.vertices.every((v) => !v.bulge)).toBe(true)
  let worstMm = 0
  const edgeCount = polyline.vertices.length - (polyline.shape ? 0 : 1)
  for (let i = 0; i <= 1024; i++) {
    const cm = sample(i / 1024)
    const point = { x: cm.x * 10, y: -cm.y * 10 }
    let nearest = Infinity
    for (let edge = 0; edge < edgeCount; edge++) {
      const a = polyline.vertices[edge]!
      const b = polyline.vertices[(edge + 1) % polyline.vertices.length]!
      const dx = b.x - a.x
      const dy = b.y - a.y
      const lengthSquared = dx * dx + dy * dy
      const projection = lengthSquared ? ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared : 0
      const t = Math.max(0, Math.min(1, projection))
      nearest = Math.min(nearest, Math.hypot(point.x - a.x - t * dx, point.y - a.y - t * dy))
    }
    worstMm = Math.max(worstMm, nearest)
  }
  expect(worstMm, '原始数学曲线到导出折线的最大采样距离（mm）').toBeLessThanOrEqual(0.1 + 1e-8)
}

describe('exportPatternDxf：独立解析的交换格式', () => {
  it('输出 AC1021 / 毫米，净样为 layer 14 闭合 LWPOLYLINE，厘米乘十且 Y 翻转', () => {
    const drawing = parse([rectangle()])
    expect(drawing.header.$ACADVER).toBe('AC1021')
    expect(drawing.header.$INSUNITS).toBe(4)
    const net = only(drawing, 'LWPOLYLINE', '14')
    expect(net.shape).toBe(true)
    expect(net.vertices).toHaveLength(4)
    expect(net.vertices.map(({ x, y }) => [x, y])).toEqual([[10, -20], [110, -20], [110, -120], [10, -120]])
    expect(drawing.tables.layer.layers['14']?.name).toBe('14')
  })

  it.each([
    { name: '全局 1cm', piece: {}, expected: [0, -130, 120, -10] },
    { name: '顶边 2cm，其余继承全局', piece: { edgeSeamAllowances: [{ edgeIndex: 0, valueCm: 2 }] }, expected: [0, -130, 120, 0] },
    { name: '裁片默认 0.5cm，顶边仍覆盖为 2cm', piece: { defaultSeamAllowance: 0.5, edgeSeamAllowances: [{ edgeIndex: 0, valueCm: 2 }] }, expected: [5, -125, 115, 0] },
  ])('毛样 layer 1 使用 $name', ({ piece, expected }) => {
    const drawing = parse([rectangle(piece)], [], { showSeamAllowance: true })
    const cut = only(drawing, 'LWPOLYLINE', '1')
    expect(cut.shape).toBe(true)
    bounds(cut.vertices).forEach((value, i) => expect(value).toBeCloseTo(expected[i]!, 8))
    expect(bounds(only(drawing, 'LWPOLYLINE', '14').vertices)).toEqual([10, -120, 110, -20])
  })

  it('关闭缝份不输出 layer 1 的实体或图层', () => {
    const drawing = parse([rectangle({ defaultSeamAllowance: 2 })], [], { showSeamAllowance: false })
    expect(drawing.entities.some((e) => e.layer === '1')).toBe(false)
    expect(drawing.tables.layer.layers['1']).toBeUndefined()
    only(drawing, 'LWPOLYLINE', '14')
  })

  it('圆弧 bulge 随 Y 翻转取反，包括默认值和闭合末段；零缝份保留圆弧', () => {
    const piece = rectangle({ vertices: [
      { x: 1, y: 2, outgoing: 'arc', arcBulge: 0.5 },
      { x: 11, y: 2, outgoing: 'arc' },
      { x: 11, y: 12, outgoing: 'arc', arcBulge: -0.25 },
    ] })
    const drawing = parse([piece], [], { seamAllowance: 0, showSeamAllowance: true })
    const net = only(drawing, 'LWPOLYLINE', '14')
    expect(net.shape).toBe(true)
    expect(net.vertices.map((v) => v.bulge)).toEqual([-0.5, -0.25, 0.25])
    expect(only(drawing, 'LWPOLYLINE', '1').vertices).toEqual(net.vertices)
  })

  it('中文名称写入 layer 15 TEXT，控制字符不能注入 DXF 组或额外实体', () => {
    const name = ' 前片\u0000\t\u001f\u007f\u0085\u009f\u2028\u2029\r\n0\nPOINT\n8\n999\n10\n123\n20\n456\n0\nTEXT\n1\n后片 '
    const drawing = parse([rectangle({ name })])
    const text = only(drawing, 'TEXT', '15')
    expect(text.text).toBe(`前片${' '.repeat(10)}0 POINT 8 999 10 123 20 456 0 TEXT 1 后片`)
    expect(text.text).not.toMatch(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/)
    expect(text.textHeight).toBe(11)
    expectPoint(text.startPoint, { x: 60, y: -70 })
    expect(drawing.entities.map((e) => e.type)).toEqual(['LWPOLYLINE', 'TEXT'])
    expect(drawing.tables.layer.layers['999']).toBeUndefined()
  })

  it.each([0.2, 1, 2, 10, 40])('文字保持画布比例（%s px/cm），不缩放净样、缝份、布纹或草稿', (scale) => {
    const pieces = [rectangle()]
    const drafts = [draftPath([{ x: 20, y: 3 }, { x: 25, y: 8 }])]
    const visible = { showSeamAllowance: true, showGrain: true }
    const before = parse(pieces, drafts, visible)
    const after = parse(pieces, drafts, { ...visible, labelHeightCm: 11 / scale })
    const label = only(after, 'TEXT', '15')
    expect(label.textHeight).toBeCloseTo(110 / scale, 8)
    expect(label.textHeight / 100).toBeCloseTo(11 / (10 * scale), 8)
    expectPoint(label.startPoint, only(before, 'TEXT', '15').startPoint)
    expect(after.header.$INSUNITS).toBe(4)
    expect(after.entities.filter((e) => e.type !== 'TEXT')).toEqual(before.entities.filter((e) => e.type !== 'TEXT'))
  })

  it('空白裁片名称不输出文字', () => {
    const drawing = parse([rectangle({ name: ' \n\t ' })], [], { labelHeightCm: 55 })
    expect(entities(drawing, 'TEXT')).toHaveLength(0)
    only(drawing, 'LWPOLYLINE', '14')
  })

  it('默认导出裁片名称，不导出布纹', () => {
    const drawing = parse([rectangle()], [], { showGrain: undefined, showLabels: undefined })
    expect(only(drawing, 'TEXT', '15').text).toBe('前片')
    expect(drawing.entities.some((e) => e.layer === '7')).toBe(false)
    expect(drawing.tables.layer.layers['7']).toBeUndefined()
  })

  it('勾选布纹后输出 layer 7，30°方向经 Y 翻转', () => {
    const piece = rectangle({ grainAngle: 30 })
    const drawing = parse([piece], [], { showGrain: true })
    const grain = only(drawing, 'LINE', '7')
    expectPoint(grain.vertices[0]!, { x: 60 - 150 * Math.cos(Math.PI / 6), y: 5 })
    expectPoint(grain.vertices[1]!, { x: 60 + 150 * Math.cos(Math.PI / 6), y: -145 })
  })

  it.each([
    { showGrain: false, showLabels: true },
    { showGrain: true, showLabels: false },
    { showGrain: true, showLabels: true },
    { showGrain: false, showLabels: false },
  ])('独立设置布纹 $showGrain 和文字 $showLabels，不改变净样、缝份和草稿', (selection) => {
    const pieces = [rectangle()]
    const drafts = [draftPath([{ x: 20, y: 3 }, { x: 25, y: 8 }])]
    const before = parse(pieces, drafts, { showSeamAllowance: true })
    const after = parse(pieces, drafts, { ...selection, showSeamAllowance: true })
    expect(entities(after, 'LINE', '7')).toHaveLength(selection.showGrain ? 1 : 0)
    expect(entities(after, 'TEXT', '15')).toHaveLength(selection.showLabels ? 1 : 0)
    expect(Boolean(after.tables.layer.layers['7'])).toBe(selection.showGrain)
    expect(Boolean(after.tables.layer.layers['15'])).toBe(selection.showLabels)
    for (const layer of ['14', '1', '8']) {
      expect(only(after, 'LWPOLYLINE', layer).vertices).toEqual(only(before, 'LWPOLYLINE', layer).vertices)
    }
    expect(after.header.$INSUNITS).toBe(4)
    if (selection.showLabels) expect(only(after, 'TEXT', '15').textHeight).toBe(11)
  })
})

describe('稳健缝份的画布与 DXF 一致性', () => {
  it('rejects incomplete pieces instead of silently omitting them from a cutting file', () => {
    const incomplete = rectangle({ id: 'short', name: '未闭合片', vertices: [{ x: 0, y: 0 }, { x: 10, y: 0 }] })
    expect(() => parse([rectangle(), incomplete], [], { showSeamAllowance: true })).toThrow(/未闭合片/)
  })

  it('exports the cleaned folded-handle outline exactly as displayed, without changing the net', () => {
    const piece = rectangle({ vertices: [
      { x: 0, y: 0, outgoing: 'cubic', handleOut: { x: 1.7146855840091493, y: -3.4293711680182986 } },
      { x: 6.963886275353524, y: -4.4078202000373015, outgoing: 'cubic',
        handleIn: { x: 4.409420052021231, y: -4.898644568030733 },
        handleOut: { x: 5.06629838685856, y: -9.125300270457886 } },
      { x: 12, y: 0, handleIn: { x: 10.71468558400915, y: -2.5706288319817014 } },
      { x: 12, y: 12 }, { x: 0, y: 12 },
    ], defaultSeamAllowance: 0.6, edgeSeamAllowances: [
      { edgeIndex: 0, valueCm: 1.2 }, { edgeIndex: 1, valueCm: 1.2 }, { edgeIndex: 3, valueCm: 2 },
    ] })
    const before = structuredClone(piece)
    const settings = { ...options, showSeamAllowance: true }
    const view = buildPatternPieceViews(patternPiecesToDocument([piece]), [piece], settings)[0]!
    const canvasPoints = Array.from(view.seamPathData.matchAll(/[ML] ([\d.e+-]+) ([\d.e+-]+)/g),
      (match) => ({ x: Number(match[1]), y: Number(match[2]) }))
    const drawing = parse([piece], [], settings)
    const exported = only(drawing, 'LWPOLYLINE', '1').vertices.map((p) => ({ x: p.x / 10, y: -p.y / 10 }))
    expect(exported).toHaveLength(canvasPoints.length)
    exported.forEach((point, i) => expectPoint(point, canvasPoints[i]!))
    expect(findPolylineSelfIntersections(exported)).toEqual([])
    expect(only(drawing, 'LWPOLYLINE', '14').vertices).toEqual(only(parse([piece]), 'LWPOLYLINE', '14').vertices)
    expect(piece).toEqual(before)
  })

  it.each([0, 1])('rejects self-intersecting source arcs even with %s cm seam', (seamAllowance) => {
    const piece = rectangle({ vertices: [
      { x: 1, y: 2, outgoing: 'arc', arcBulge: 0.5 },
      { x: 11, y: 2, outgoing: 'arc' },
      { x: 11, y: 12, outgoing: 'arc', arcBulge: -0.75 },
    ] })
    expect(() => parse([piece], [], { showSeamAllowance: true, seamAllowance })).toThrow(/前片.*自交/)
    const netOnly = parse([piece])
    expect(only(netOnly, 'LWPOLYLINE', '14').vertices.map((v) => v.bulge)).toEqual([-0.5, -0.25, 0.75])
    const view = buildPatternPieceViews(patternPiecesToDocument([piece]), [piece], { ...options, showSeamAllowance: true })[0]!
    expect(view.seamPathData).toBe('')
    expect(view.pathData).toContain(' A ')
  })

  it('hides an invalid seam instead of pretending the net is the seam, and blocks its export', () => {
    const piece = rectangle({ vertices: [[0, 0], [4, 0], [4, 4], [2, 4], [2, 8], [8, 8], [8, 4], [6, 4], [6, 0], [10, 0], [10, 10], [0, 10]]
      .map(([x, y]) => ({ x: x!, y: y! })) })
    const valid = rectangle({ id: 'valid' })
    const settings = { ...options, showSeamAllowance: true, seamAllowance: 1.1 }
    const views = buildPatternPieceViews(patternPiecesToDocument([piece, valid]), [piece, valid], settings)
    expect(views[0]!.seamPathData).toBe('')
    expect(views[0]!.pathData).toContain(' L ')
    expect(views[1]!.seamPathData).not.toBe('')
    expect(() => parse([piece, valid], [], settings)).toThrow(/孔洞.*无法导出/)
  })
})

describe('曲线折线化精度（独立数学曲线采样，误差 ≤ 0.1mm）', () => {
  it('三次 Bezier 的弯曲和拐点不退化成锚点连线', () => {
    const controls = [{ x: 1, y: 2 }, { x: 25, y: -30 }, { x: -18, y: 40 }, { x: 11, y: 2 }]
    const piece = rectangle()
    piece.vertices[0] = { ...controls[0]!, outgoing: 'cubic', handleOut: controls[1] }
    piece.vertices[1] = { ...controls[3]!, handleIn: controls[2] }
    const net = only(parse([piece]), 'LWPOLYLINE', '14')
    expect(net.shape).toBe(true)
    expectCurve(net, (t) => bezier(controls, t))
  })

  it('二次 Bezier 闭合末边自适应采样，零缝份毛样保留同一曲线', () => {
    const piece = rectangle({ vertices: [
      { x: 1, y: 2 }, { x: 11, y: 2 },
      { x: 11, y: 12, outgoing: 'quadratic', handleOut: { x: -20, y: 28 } },
    ] })
    const drawing = parse([piece], [], { seamAllowance: 0, showSeamAllowance: true })
    const net = only(drawing, 'LWPOLYLINE', '14')
    const cut = only(drawing, 'LWPOLYLINE', '1')
    expect(net.shape).toBe(true)
    expect(cut.shape).toBe(true)
    expect(cut.vertices).toEqual(net.vertices)
    expectCurve(cut, (t) => bezier([piece.vertices[2]!, { x: -20, y: 28 }, piece.vertices[0]!], t))
    expectPoint(net.vertices[0]!, { x: 10, y: -20 })
    expect(net.vertices.at(-1)).not.toEqual(net.vertices[0])
  })

  it.each([false, true])('Catmull-Rom closed=%s 的所有边（含端点钳制或闭合环绕）', (closed) => {
    const vertices: PathVertex[] = [{ x: 0, y: 0 }, { x: 1, y: 20 }, { x: 11, y: -10 }, { x: 20, y: 8 }]
      .map((p) => ({ ...p, outgoing: 'spline' }))
    const drawing = closed ? parse([rectangle({ vertices })]) : parse([], [draftPath(vertices)])
    const poly = only(drawing, 'LWPOLYLINE')
    expect(poly.shape).toBe(closed)
    const extended = closed
      ? [vertices.at(-1)!, ...vertices, vertices[0]!, vertices[1]!]
      : [vertices[0]!, ...vertices, vertices.at(-1)!]
    for (let i = 0; i < vertices.length - (closed ? 0 : 1); i++) {
      expectCurve(poly, (t) => catmull(extended[i]!, extended[i + 1]!, extended[i + 2]!, extended[i + 3]!, t))
    }
    if (!closed) {
      expectPoint(poly.vertices[0]!, { x: 0, y: 0 })
      expectPoint(poly.vertices.at(-1)!, { x: 200, y: -80 })
    }
  })

  it.each(['cubic', 'quadratic'] as const)('开曲线 %s 共线回折不能误判为平直弦', (outgoing) => {
    const controls = outgoing === 'cubic'
      ? [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: -15, y: 0 }, { x: 1, y: 0 }]
      : [{ x: 0, y: 0 }, { x: 15, y: 0 }, { x: 1, y: 0 }]
    const draft = draftPath([
      { ...controls[0]!, outgoing, handleOut: controls[1] },
      { ...controls.at(-1)!, handleIn: outgoing === 'cubic' ? controls[2] : undefined },
    ])
    const poly = only(parse([], [draft]), 'LWPOLYLINE', '8')
    expect(poly.shape).toBe(false)
    expectPoint(poly.vertices[0]!, { x: 0, y: 0 })
    expectPoint(poly.vertices.at(-1)!, { x: 10, y: 0 })
    expectCurve(poly, (t) => bezier(controls, t))
  })
})

describe('草稿实体', () => {
  it('line / constructionLine / polyline / circle / point 使用对应实体、毫米坐标及数字图层', () => {
    const drafts: CadEntity[] = [
      { id: 'line', type: 'line', layerId: 'layer-net', start: { x: 1, y: 2 }, end: { x: -3, y: 4 } },
      { id: 'construction', type: 'constructionLine', layerId: 'layer-construction', start: { x: 2, y: 3 }, end: { x: 4, y: 5 } },
      { ...draftPath([{ x: 1, y: 2 }, { x: 3, y: 4 }, { x: 5, y: 6 }]), layerId: 'layer-seam' },
      { id: 'circle', type: 'circle', layerId: 'layer-drill', center: { x: 3, y: 4 }, radius: 2.5 },
      { id: 'point', type: 'point', layerId: 'layer-notch', position: { x: -2, y: 3 } },
    ]
    const drawing = parse([], drafts)
    expect(drawing.entities.map((e) => [e.type, e.layer])).toEqual([
      ['LINE', '14'], ['LINE', '8'], ['LWPOLYLINE', '1'], ['CIRCLE', '13'], ['POINT', '4'],
    ])
    expect(only(drawing, 'LINE', '14').vertices.map(({ x, y }) => [x, y])).toEqual([[10, -20], [-30, -40]])
    expect(only(drawing, 'LINE', '8').vertices.map(({ x, y }) => [x, y])).toEqual([[20, -30], [40, -50]])
    const poly = only(drawing, 'LWPOLYLINE', '1')
    expect(poly.shape).toBe(false)
    expect(poly.vertices.map(({ x, y }) => [x, y])).toEqual([[10, -20], [30, -40], [50, -60]])
    const circle = only(drawing, 'CIRCLE', '13')
    expectPoint(circle.center, { x: 30, y: -40 })
    expect(circle.radius).toBe(25)
    expectPoint(only(drawing, 'POINT', '4').position, { x: -20, y: -30 })
    expect(Object.keys(drawing.tables.layer.layers).every((name) => /^\d+$/.test(name))).toBe(true)
  })

  it('两个 bulge=1 的顶点保留为双半圆闭合草稿，不因不足三个顶点丢弃', () => {
    const draft = draftPath([], true)
    draft.vertices = [{ x: -2, y: 0, bulge: 1 }, { x: 2, y: 0, bulge: 1 }]
    const poly = only(parse([], [draft]), 'LWPOLYLINE', '8')
    expect(poly.shape).toBe(true)
    expect(poly.vertices).toHaveLength(2)
    expectPoint(poly.vertices[0]!, { x: -20, y: 0 })
    expectPoint(poly.vertices[1]!, { x: 20, y: 0 })
    expect(poly.vertices.map((v) => v.bulge)).toEqual([-1, -1])
  })

  it.each([
    { counterClockwise: undefined, start: 120, end: 330 },
    { counterClockwise: true, start: 120, end: 330 },
    { counterClockwise: false, start: 330, end: 120 },
  ])('ARC counterClockwise=$counterClockwise 在 Y 翻转后正确选择起终点', ({ counterClockwise, start, end }) => {
    const drawing = parse([], [{
      id: 'arc', type: 'arc', layerId: 'layer-mirror', center: { x: 2, y: 3 }, radius: 2.5,
      startAngle: Math.PI / 6, endAngle: Math.PI * 4 / 3, counterClockwise,
    }])
    const arc = only(drawing, 'ARC', '6')
    expectPoint(arc.center, { x: 20, y: -30 })
    expect(arc.radius).toBe(25)
    // dxf-parser 把 DXF 中的角度还原为弧度。
    expect(arc.startAngle).toBeCloseTo(start * Math.PI / 180, 10)
    expect(arc.endAngle).toBeCloseTo(end * Math.PI / 180, 10)
  })

  it('隐藏草稿在校验前过滤，未知内部图层回退到数字 layer 8', () => {
    const drawing = parse([], [
      { id: 'hidden', type: 'circle', layerId: 'layer-drill', center: { x: NaN, y: Infinity }, radius: -1, visible: false },
      { id: 'visible', type: 'point', layerId: 'custom-layer', position: { x: 3, y: 4 }, visible: true },
    ])
    expect(drawing.entities).toHaveLength(1)
    expectPoint(only(drawing, 'POINT', '8').position, { x: 30, y: -40 })
    expect(drawing.tables.layer.layers['13']).toBeUndefined()
  })
})

describe('输入校验和编辑状态', () => {
  it.each([0, -1, NaN, Infinity, Number.MAX_VALUE])('拒绝非法文字高度 %s', (labelHeightCm) => {
    expect(() => parse([rectangle()], [], { labelHeightCm })).toThrow(/文字高度必须大于零|无效坐标或尺寸/)
  })

  it('关闭文字时不校验或输出文字高度', () => {
    const drawing = parse([rectangle()], [], { showLabels: false, labelHeightCm: NaN })
    expect(entities(drawing, 'TEXT')).toHaveLength(0)
    only(drawing, 'LWPOLYLINE', '14')
  })

  it('空数据、不可导出的短路径及全隐藏草稿抛出中文错误', () => {
    const message = '当前服装没有可导出的裁片或草稿。'
    expect(() => exportPatternDxf([], [], options)).toThrow(message)
    expect(() => exportPatternDxf([rectangle({ vertices: [{ x: 0, y: 0 }, { x: 1, y: 1 }] })], [draftPath([{ x: 0, y: 0 }])], options)).toThrow(message)
    expect(() => exportPatternDxf([], [{ id: 'hidden', type: 'point', layerId: 'layer-drill', position: { x: 0, y: 0 }, visible: false }], options)).toThrow(message)
  })

  it('拒绝非有限裁片 / 草稿坐标及厘米换算溢出', () => {
    const piece = rectangle()
    piece.vertices[0]!.x = NaN
    expect(() => parse([piece])).toThrow('无效坐标或尺寸')
    expect(() => parse([], [{ id: 'bad-line', type: 'line', layerId: 'layer-net', start: { x: 0, y: 0 }, end: { x: 1, y: Infinity } }])).toThrow('无效坐标或尺寸')
    expect(() => parse([], [{ id: 'overflow', type: 'point', layerId: 'layer-drill', position: { x: Number.MAX_VALUE, y: 0 } }])).toThrow('无效坐标或尺寸')
  })

  it('拒绝非有限出入控制点及 bulge，不把坏曲线悄悄输出成直线', () => {
    const piece = rectangle()
    piece.vertices[0] = { x: 1, y: 2, outgoing: 'quadratic', handleOut: { x: NaN, y: 3 } }
    expect(() => parse([piece])).toThrow('无效坐标或尺寸')
    expect(() => parse([], [draftPath([
      { x: 0, y: 0, outgoing: 'cubic', handleOut: { x: 1, y: 2 } },
      { x: 3, y: 4, handleIn: { x: 2, y: -Infinity } },
    ])])).toThrow('无效坐标或尺寸')
    piece.vertices[0] = { x: 1, y: 2, outgoing: 'arc', arcBulge: NaN }
    expect(() => parse([piece])).toThrow('无效坐标或尺寸')
  })

  it.each([
    { name: '全局', piece: {}, seamAllowance: -1 },
    { name: '裁片默认', piece: { defaultSeamAllowance: -1 }, seamAllowance: 1 },
    { name: '单边', piece: { edgeSeamAllowances: [{ edgeIndex: 1, valueCm: -1 }] }, seamAllowance: 1 },
  ])('拒绝$name负缝份', ({ piece, seamAllowance }) => {
    expect(() => parse([rectangle(piece)], [], { showSeamAllowance: true, seamAllowance })).toThrow('缝份不能为负数')
  })

  it('拒绝非有限全局和单边缝份', () => {
    expect(() => parse([rectangle()], [], { showSeamAllowance: true, seamAllowance: Infinity })).toThrow('无效坐标或尺寸')
    expect(() => parse([rectangle({ edgeSeamAllowances: [{ edgeIndex: 0, valueCm: NaN }] })], [], { showSeamAllowance: true })).toThrow('无效坐标或尺寸')
  })

  it.each([
    { type: 'circle' as const, radius: 0, error: '半径必须大于零' },
    { type: 'arc' as const, radius: -1, error: '半径必须大于零' },
    { type: 'circle' as const, radius: Infinity, error: '无效坐标或尺寸' },
    { type: 'arc' as const, radius: NaN, error: '无效坐标或尺寸' },
  ])('拒绝 $type 非法半径 $radius', ({ type, radius, error }) => {
    const draft: CadEntity = { id: 'bad-radius', type, layerId: 'layer-construction', center: { x: 0, y: 0 }, radius, startAngle: 0, endAngle: 1 }
    expect(() => parse([], [draft])).toThrow(error)
  })

  it('拒绝非有限圆弧角度', () => {
    expect(() => parse([], [{ id: 'bad-angle', type: 'arc', layerId: 'layer-construction', center: { x: 1, y: 2 }, radius: 1, startAngle: 0, endAngle: NaN }])).toThrow('无效坐标或尺寸')
  })

  it('导出不修改裁片、控制点、缝份、草稿 bulge 或选项', () => {
    const piece = rectangle({ defaultSeamAllowance: 0.7, edgeSeamAllowances: [{ edgeIndex: 1, valueCm: 1.5 }] })
    piece.vertices[0] = { x: 1, y: 2, outgoing: 'quadratic', handleOut: { x: 5, y: -3 } }
    const draft = draftPath([], true)
    draft.vertices = [{ x: -2, y: 0, bulge: 1 }, { x: 2, y: 0, bulge: 1 }]
    const input = { pieces: [piece], drafts: [draft], options: { ...options, showSeamAllowance: true } }
    const snapshot = structuredClone(input)
    expect(new DxfParser().parseSync(exportPatternDxf(input.pieces, input.drafts, input.options))).not.toBeNull()
    expect(input).toEqual(snapshot)
  })

  it('再次导出采用编辑后的坐标和名称，而不是模板原始状态', () => {
    const block = ALL_BLOCKS[0]!
    const original = block.generate(DEFAULT_MEASUREMENTS, block.defaultParams, DEFAULT_FABRICS[0]!)
    const before = parse(original)
    const edited = structuredClone(original)
    edited[0]!.name = '手改后的前片'
    edited[0]!.vertices[0]!.x += 3.5
    edited[0]!.vertices[0]!.y -= 2
    const after = parse(edited)
    const oldPoint = entities(before, 'LWPOLYLINE', '14')[0]!.vertices[0]!
    const newPoint = entities(after, 'LWPOLYLINE', '14')[0]!.vertices[0]!
    expectPoint(newPoint, { x: oldPoint.x + 35, y: oldPoint.y + 20 })
    expect(entities(after, 'TEXT', '15')[0]!.text).toBe('手改后的前片')
    expect(entities(before, 'TEXT', '15')[0]!.text).toBe(original[0]!.name)
  })
})

describe('生成模板 export → parse 冒烟', () => {
  it.each(ALL_BLOCKS)('$id 的净样、毛样、中文名称和布纹均可独立读取', (block) => {
    const pieces = block.generate(DEFAULT_MEASUREMENTS, block.defaultParams, DEFAULT_FABRICS[0]!)
    expect(pieces.length).toBeGreaterThan(0)
    const drawing = parse(pieces, [], { showSeamAllowance: true, showGrain: true })
    expect(entities(drawing, 'LWPOLYLINE', '14')).toHaveLength(pieces.length)
    expect(entities(drawing, 'LWPOLYLINE', '1')).toHaveLength(pieces.length)
    expect(entities(drawing, 'LINE', '7')).toHaveLength(pieces.length)
    expect(entities(drawing, 'TEXT', '15').map((e) => e.text)).toEqual(pieces.map((p) => p.name))
    for (const poly of entities(drawing, 'LWPOLYLINE')) {
      expect(poly.shape).toBe(true)
      expect(poly.vertices.length).toBeGreaterThanOrEqual(3)
      expect(poly.vertices.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true)
    }
  })
})
