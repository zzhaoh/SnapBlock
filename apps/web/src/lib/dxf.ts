import {
  AAMA_LAYER,
  centroid,
  grainLineEndpoints,
  internalLayerToAama,
  offsetPieceSeamOutline,
  resolveEdgeAllowances,
  SeamOutlineError,
  type CadEntity,
  type PathVertex,
  type PatternPiece,
  type PatternViewportOptions,
  type Point2D,
} from '@snapblock/core'
import { DxfWriter, LWPolylineFlags, Units, point3d, type LWPolylineVertex } from '@tarikjabiri/dxf'

type DxfExportOptions = Pick<PatternViewportOptions, 'seamAllowance' | 'showSeamAllowance' | 'showGrain'> & {
  labelHeightCm: number
  showLabels?: boolean
}
const CURVE_TOLERANCE_CM = 0.01

function finite(...values: number[]): void {
  if (values.some((value) => !Number.isFinite(value))) {
    throw new Error('版图包含无效坐标或尺寸，无法导出 DXF。')
  }
}

function dxfPoint(point: Point2D) {
  const x = point.x * 10
  const y = -point.y * 10
  finite(x, y)
  return point3d(x, y)
}

function midpoint(a: Point2D, b: Point2D): Point2D {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
}

function distanceToSegment(point: Point2D, start: Point2D, end: Point2D): number {
  const dx = end.x - start.x
  const dy = end.y - start.y
  const lengthSquared = dx * dx + dy * dy
  const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1,
    ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared,
  ))
  return Math.hypot(point.x - start.x - t * dx, point.y - start.y - t * dy)
}

function appendBezier(
  points: LWPolylineVertex[],
  start: Point2D,
  control1: Point2D,
  control2: Point2D,
  end: Point2D,
  depth = 0,
): void {
  if (Math.max(distanceToSegment(control1, start, end), distanceToSegment(control2, start, end)) <= CURVE_TOLERANCE_CM) {
    points.push({ point: dxfPoint(end) })
    return
  }
  if (depth >= 20) throw new Error('曲线过于复杂，无法在指定精度内导出 DXF。')
  const a = midpoint(start, control1)
  const b = midpoint(control1, control2)
  const c = midpoint(control2, end)
  const d = midpoint(a, b)
  const e = midpoint(b, c)
  const middle = midpoint(d, e)
  appendBezier(points, start, a, d, middle, depth + 1)
  appendBezier(points, middle, e, c, end, depth + 1)
}

function pathToDxfVertices(vertices: PathVertex[], closed: boolean): LWPolylineVertex[] {
  for (const vertex of vertices) {
    dxfPoint(vertex)
    if (vertex.handleIn) dxfPoint(vertex.handleIn)
    if (vertex.handleOut) dxfPoint(vertex.handleOut)
    if (vertex.arcBulge !== undefined) finite(vertex.arcBulge)
  }
  const points: LWPolylineVertex[] = [{ point: dxfPoint(vertices[0]!) }]
  const edgeCount = closed ? vertices.length : vertices.length - 1
  for (let i = 0; i < edgeCount; i++) {
    const start = vertices[i]!
    const end = vertices[(i + 1) % vertices.length]!
    const mode = start.outgoing ?? 'line'
    if (mode === 'line' || mode === 'arc') {
      // Y 轴翻转会反转圆弧方向，bulge 必须同时取反。
      if (mode === 'arc') points[points.length - 1]!.bulge = -(start.arcBulge ?? 0.25)
      points.push({ point: dxfPoint(end) })
      continue
    }
    let control1: Point2D
    let control2: Point2D
    if (mode === 'quadratic') {
      const control = start.handleOut ?? midpoint(start, end)
      control1 = { x: start.x + (control.x - start.x) * 2 / 3, y: start.y + (control.y - start.y) * 2 / 3 }
      control2 = { x: end.x + (control.x - end.x) * 2 / 3, y: end.y + (control.y - end.y) * 2 / 3 }
    } else if (mode === 'spline') {
      const previous = vertices[closed ? (i - 1 + vertices.length) % vertices.length : Math.max(0, i - 1)]!
      const next = vertices[closed ? (i + 2) % vertices.length : Math.min(vertices.length - 1, i + 2)]!
      control1 = { x: start.x + (end.x - previous.x) / 6, y: start.y + (end.y - previous.y) / 6 }
      control2 = { x: end.x - (next.x - start.x) / 6, y: end.y - (next.y - start.y) / 6 }
    } else {
      control1 = start.handleOut ?? start
      control2 = end.handleIn ?? end
    }
    appendBezier(points, start, control1, control2, end)
  }
  if (closed) points.pop()
  return points
}

export function exportPatternDxf(
  pieces: PatternPiece[],
  drafts: CadEntity[],
  options: DxfExportOptions,
): string {
  const labelHeightMm = options.labelHeightCm * 10
  if (options.showLabels !== false) {
    finite(labelHeightMm)
    if (labelHeightMm <= 0) throw new Error('裁片名称文字高度必须大于零，无法导出 DXF。')
  }
  const writer = new DxfWriter()
  writer.setUnits(Units.Millimeters)
  const layers = new Set<number>()
  let geometryCount = 0

  function layer(number: number) {
    const layerName = String(number)
    if (!layers.has(number)) {
      writer.addLayer(layerName, 7)
      layers.add(number)
    }
    return { layerName }
  }

  function addPath(vertices: PathVertex[], closed: boolean, layerNumber: number) {
    if (vertices.length < 2) return
    writer.addLWPolyline(pathToDxfVertices(vertices, closed), {
      ...layer(layerNumber), flags: closed ? LWPolylineFlags.Closed : LWPolylineFlags.None,
    })
    geometryCount++
  }

  for (const piece of pieces) {
    if (piece.vertices.length < 3) {
      if (options.showSeamAllowance) throw new Error(`裁片「${piece.name}」不足三个顶点，无法导出含毛样的 DXF。`)
      continue
    }
    addPath(piece.vertices, true, AAMA_LAYER.sewLine)
    if (options.showSeamAllowance) {
      const allowances = resolveEdgeAllowances(piece, options.seamAllowance)
      finite(...allowances)
      if (allowances.some((value) => value < 0)) throw new Error('缝份不能为负数，无法导出 DXF。')
      try {
        const sampled = offsetPieceSeamOutline(piece.vertices, allowances)
        const outline = allowances.every((value) => value === 0) ? piece.vertices : sampled
        addPath(outline, true, AAMA_LAYER.boundary)
      } catch (error) {
        if (!(error instanceof SeamOutlineError)) throw error
        throw new Error(`裁片「${piece.name}」：${error.message} 无法导出含毛样的 DXF。`)
      }
    }
    const center = centroid(piece.vertices)
    if (options.showGrain) {
      const grain = grainLineEndpoints(center, piece.grainAngle ?? 0)
      writer.addLine(dxfPoint(grain.start), dxfPoint(grain.end), layer(AAMA_LAYER.grainLine))
    }
    if (options.showLabels !== false) {
      const name = piece.name.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ').trim()
      if (name) writer.addText(dxfPoint(center), labelHeightMm, name, layer(AAMA_LAYER.annotation))
    }
  }

  for (const draft of drafts) {
    if (draft.visible === false) continue
    const layerNumber = internalLayerToAama(draft.layerId) ?? AAMA_LAYER.internalLine
    switch (draft.type) {
      case 'line':
      case 'constructionLine':
        writer.addLine(dxfPoint(draft.start), dxfPoint(draft.end), layer(layerNumber))
        geometryCount++
        break
      case 'polyline':
        addPath(draft.vertices.map((vertex) => ({
          ...vertex,
          outgoing: vertex.outgoing ?? (vertex.bulge ? 'arc' : 'line'),
          arcBulge: vertex.arcBulge ?? vertex.bulge,
        })), draft.closed, layerNumber)
        break
      case 'circle':
      case 'arc': {
        const center = dxfPoint(draft.center)
        const radius = draft.radius * 10
        finite(radius)
        if (radius <= 0) throw new Error('圆或圆弧半径必须大于零，无法导出 DXF。')
        if (draft.type === 'circle') {
          writer.addCircle(center, radius, layer(layerNumber))
        } else {
          finite(draft.startAngle, draft.endAngle)
          const degrees = (angle: number) => ((-angle * 180 / Math.PI) % 360 + 360) % 360
          const reverse = draft.counterClockwise !== false
          writer.addArc(center, radius,
            degrees(reverse ? draft.endAngle : draft.startAngle),
            degrees(reverse ? draft.startAngle : draft.endAngle), layer(layerNumber))
        }
        geometryCount++
        break
      }
      case 'point': {
        const point = dxfPoint(draft.position)
        writer.addPoint(point.x, point.y, point.z, layer(layerNumber))
        geometryCount++
        break
      }
    }
  }
  if (geometryCount === 0) throw new Error('当前服装没有可导出的裁片或草稿。')
  return writer.stringify()
}
