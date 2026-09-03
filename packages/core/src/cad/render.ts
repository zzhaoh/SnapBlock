import type { PathVertex, Point2D } from '../types.js'
import { buildPathData, flattenVertices } from '../geometry/path.js'
import { centroid } from '../geometry/point.js'
import { grainLineEndpoints } from '../geometry/grain.js'
import type { SeamLineView } from '../seams/allowance.js'
import { docGetVisibleEntities } from './document.js'
import type { CadDocument } from './document.js'
import { getLayer, isEntityVisible, lineStyleToDash } from './layer.js'
import type {
  ArcEntity,
  CadEntity,
  CircleEntity,
  PatternPieceEntity,
  PolylineEntity,
  PolylineVertex,
  RenderLayer,
  RenderPrimitive,
} from './types.js'

export interface RenderOptions {
  /** 缝份外轮廓（曲线级 offset 后的点） */
  seamOutlines?: Map<string, Point2D[]>
  selectedEntityIds?: Set<string>
  showGrain?: boolean
  /** 净样 / 毛样 / 双线 */
  seamLineView?: SeamLineView
}
/** 将 CAD 文档渲染为图元列表（模型/视图分离，参考 RS_Painter） */
export function renderDocument(
  doc: CadDocument,
  options: RenderOptions = {},
): RenderLayer[] {
  const layerMap = new Map<string, RenderLayer>()

  for (const layer of doc.layers.layers) {
    layerMap.set(layer.id, {
      layerId: layer.id,
      layerName: layer.name,
      visible: layer.visible,
      primitives: [],
    })
  }

  for (const entity of docGetVisibleEntities(doc)) {
    if (!isEntityVisible(doc.layers, entity.layerId, entity.visible !== false)) continue
    const layer = getLayer(doc.layers, entity.layerId)
    if (!layer) continue

    const renderLayer = layerMap.get(layer.id)
    if (!renderLayer || !renderLayer.visible) continue

    const selected = options.selectedEntityIds?.has(entity.id) ?? false
    const stroke = selected ? '#0077b6' : (entity.color ?? layer.color)
    const strokeWidth = entity.lineWeight ?? layer.lineWeight
    const dash = lineStyleToDash(entity.lineStyle ?? layer.lineStyle)

    const primitives = entityToPrimitives(entity, { stroke, strokeWidth, dash, options })
    renderLayer.primitives.push(...primitives)
  }

  return [...layerMap.values()].filter((l) => l.primitives.length > 0 || l.visible)
}

function entityToPrimitives(
  entity: CadEntity,
  ctx: {
    stroke: string
    strokeWidth: number
    dash?: number[]
    options: RenderOptions
  },
): RenderPrimitive[] {
  switch (entity.type) {
    case 'line':
    case 'constructionLine':
      return [linePrimitive(entity.start, entity.end, ctx)]

    case 'circle':
      return [circlePrimitive(entity, ctx)]

    case 'arc':
      return [arcPathPrimitive(entity, ctx)]

    case 'polyline':
      return [polylinePathPrimitive(entity, ctx)]

    case 'patternPiece':
      return patternPiecePrimitives(entity, ctx)

    case 'point':
      return [
        {
          kind: 'point',
          x: entity.position.x,
          y: entity.position.y,
          r: 3,
          fill: ctx.stroke,
        },
      ]

    default:
      return []
  }
}

function linePrimitive(
  start: { x: number; y: number },
  end: { x: number; y: number },
  ctx: { stroke: string; strokeWidth: number; dash?: number[] },
): RenderPrimitive {
  return {
    kind: 'line',
    x1: start.x,
    y1: start.y,
    x2: end.x,
    y2: end.y,
    stroke: ctx.stroke,
    strokeWidth: ctx.strokeWidth,
    dash: ctx.dash,
  }
}

function circlePrimitive(
  entity: CircleEntity,
  ctx: { stroke: string; strokeWidth: number; dash?: number[] },
): RenderPrimitive {
  return {
    kind: 'circle',
    cx: entity.center.x,
    cy: entity.center.y,
    r: entity.radius,
    stroke: ctx.stroke,
    strokeWidth: ctx.strokeWidth,
  }
}

function arcPathPrimitive(
  entity: ArcEntity,
  ctx: { stroke: string; strokeWidth: number; dash?: number[] },
): RenderPrimitive {
  const start = {
    x: entity.center.x + entity.radius * Math.cos(entity.startAngle),
    y: entity.center.y + entity.radius * Math.sin(entity.startAngle),
  }
  const end = {
    x: entity.center.x + entity.radius * Math.cos(entity.endAngle),
    y: entity.center.y + entity.radius * Math.sin(entity.endAngle),
  }
  const largeArc = Math.abs(entity.endAngle - entity.startAngle) > Math.PI ? 1 : 0
  const sweep = entity.counterClockwise !== false ? 1 : 0
  const d = `M ${start.x} ${start.y} A ${entity.radius} ${entity.radius} 0 ${largeArc} ${sweep} ${end.x} ${end.y}`
  return { kind: 'path', d, stroke: ctx.stroke, strokeWidth: ctx.strokeWidth, dash: ctx.dash }
}

function polylinePathPrimitive(
  entity: PolylineEntity,
  ctx: { stroke: string; strokeWidth: number; dash?: number[] },
): RenderPrimitive {
  const d = polylineVerticesToPath(entity.vertices, entity.closed)
  return { kind: 'path', d, stroke: ctx.stroke, strokeWidth: ctx.strokeWidth, dash: ctx.dash }
}

function patternPiecePrimitives(
  entity: PatternPieceEntity,
  ctx: {
    stroke: string
    strokeWidth: number
    dash?: number[]
    options: RenderOptions
  },
): RenderPrimitive[] {
  const primitives: RenderPrimitive[] = []
  const view: SeamLineView = ctx.options.seamLineView ?? 'both'
  const showCut = view === 'both' || view === 'cut'
  const showNet = view === 'both' || view === 'net'

  const seamPoints = ctx.options.seamOutlines?.get(entity.pieceId)
  if (showCut && seamPoints && seamPoints.length >= 3) {
    let d = `M ${seamPoints[0]!.x} ${seamPoints[0]!.y}`
    for (let i = 1; i < seamPoints.length; i++) {
      d += ` L ${seamPoints[i]!.x} ${seamPoints[i]!.y}`
    }
    d += ' Z'
    primitives.push({
      kind: 'path',
      d,
      fill: `${ctx.stroke}33`,
      stroke: ctx.stroke,
      strokeWidth: ctx.strokeWidth,
    })
  }

  if (showNet) {
    const netD = polylineVerticesToPath(entity.vertices, entity.closed)
    primitives.push({
      kind: 'path',
      d: netD,
      stroke: ctx.stroke,
      strokeWidth: ctx.strokeWidth,
      dash: [6, 4],
    })
  }
  if (ctx.options.showGrain !== false) {
    const flat = entity.vertices.map((v) => ({ x: v.x, y: v.y }))
    const c = centroid(flat)
    const grain = grainLineEndpoints(c, entity.grainAngle ?? 0)
    primitives.push({
      kind: 'line',
      x1: grain.start.x,
      y1: grain.start.y,
      x2: grain.end.x,
      y2: grain.end.y,
      stroke: '#e63946',
      strokeWidth: 1.5,
    })
  }

  primitives.push({
    kind: 'text',
    x: centroid(entity.vertices.map((v) => ({ x: v.x, y: v.y }))).x,
    y: centroid(entity.vertices.map((v) => ({ x: v.x, y: v.y }))).y,
    text: entity.name,
    fill: '#333',
    fontSize: 12,
  })

  return primitives
}

/** PolylineVertex（bulge）→ SVG path */
export function polylineVerticesToPath(vertices: PolylineVertex[], closed: boolean): string {
  if (vertices.length === 0) return ''
  const pathVertices = polylineToPathVertices(vertices)
  return buildPathData(pathVertices, closed)
}

function polylineToPathVertices(vertices: PolylineVertex[]): PathVertex[] {
  return vertices.map((v) => {
    const bulge = v.bulge ?? 0
    if (Math.abs(bulge) < 1e-9) return { x: v.x, y: v.y, outgoing: 'line' as const }
    return { x: v.x, y: v.y, outgoing: 'arc' as const, arcBulge: bulge }
  })
}

/** PathVertex → PolylineVertex（用于 adapter 回写） */
export function pathVerticesToPolyline(vertices: PathVertex[]): PolylineVertex[] {
  return vertices.map((v) => ({
    x: v.x,
    y: v.y,
    ...(v.outgoing === 'arc' && v.arcBulge !== undefined ? { bulge: v.arcBulge } : {}),
  }))
}

/** 从裁片 flatten 点构建缝份层图元 */
export function renderSeamOutline(seamPoints: Point2D[]): RenderPrimitive {
  let d = `M ${seamPoints[0]!.x} ${seamPoints[0]!.y}`
  for (let i = 1; i < seamPoints.length; i++) {
    d += ` L ${seamPoints[i]!.x} ${seamPoints[i]!.y}`
  }
  d += ' Z'
  return {
    kind: 'path',
    d,
    fill: '#40916c33',
    stroke: '#40916c',
    strokeWidth: 1,
  }
}

export function flattenPatternPieceEntity(entity: PatternPieceEntity, steps = 16): Point2D[] {
  const pathVertices = polylineToPathVertices(entity.vertices)
  return flattenVertices(pathVertices, entity.closed, steps)
}
