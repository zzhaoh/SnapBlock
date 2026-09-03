import type { Point2D } from '../types.js'
import type { CurveMode } from '../types.js'

/** CAD 实体类型（参考 LibreCAD RS2::EntityType 精简版） */
export type EntityType =
  | 'point'
  | 'line'
  | 'arc'
  | 'circle'
  | 'polyline'
  | 'patternPiece'
  | 'constructionLine'
  | 'container'

/** 线型 */
export type LineStyle = 'solid' | 'dashed' | 'dotted' | 'construction'

/** 实体公共属性 */
export interface CadEntityBase {
  id: string
  type: EntityType
  layerId: string
  /** 实体级可见性（图层隐藏时仍不可见） */
  visible?: boolean
  /** 实体级锁定（图层锁定时仍不可编辑） */
  locked?: boolean
  color?: string
  lineWeight?: number
  lineStyle?: LineStyle
}

export interface PointEntity extends CadEntityBase {
  type: 'point'
  position: Point2D
}

export interface LineEntity extends CadEntityBase {
  type: 'line'
  start: Point2D
  end: Point2D
}

export interface ConstructionLineEntity extends CadEntityBase {
  type: 'constructionLine'
  start: Point2D
  end: Point2D
}

export interface ArcEntity extends CadEntityBase {
  type: 'arc'
  center: Point2D
  radius: number
  /** 弧度，0 = 正 X 轴 */
  startAngle: number
  endAngle: number
  counterClockwise?: boolean
}

export interface CircleEntity extends CadEntityBase {
  type: 'circle'
  center: Point2D
  radius: number
}

/** 多段线顶点（可含 bulge 圆弧段，与 DXF polyline 一致） */
export interface PolylineVertex {
  x: number
  y: number
  /** tan(θ/4)，正=逆时针弧 */
  bulge?: number
  /** 草稿线编辑：曲线类型 */
  outgoing?: CurveMode
  handleIn?: Point2D
  handleOut?: Point2D
  arcBulge?: number
}

export interface PolylineEntity extends CadEntityBase {
  type: 'polyline'
  vertices: PolylineVertex[]
  closed: boolean
}

/** 裁片复合实体（打版领域，等价于 RS_Polyline + 元数据） */
export interface PatternPieceEntity extends CadEntityBase {
  type: 'patternPiece'
  pieceId: string
  name: string
  /** 引用 document 内 polyline 实体 id，或直接内嵌顶点 */
  polylineId?: string
  vertices: PolylineVertex[]
  closed: true
  grainAngle?: number
  structurePointIds?: string[]
}

/** 容器实体（类似 RS_EntityContainer / RS_Block） */
export interface ContainerEntity extends CadEntityBase {
  type: 'container'
  name: string
  childIds: string[]
}

export type CadEntity =
  | PointEntity
  | LineEntity
  | ConstructionLineEntity
  | ArcEntity
  | CircleEntity
  | PolylineEntity
  | PatternPieceEntity
  | ContainerEntity

/** 图层（类似 RS_Layer） */
export interface CadLayer {
  id: string
  name: string
  visible: boolean
  locked: boolean
  color: string
  lineStyle: LineStyle
  lineWeight: number
  /** AAMA / ASTM DXF 图层号（导出时使用） */
  aamaNumber?: number
}

/** 捕捉模式 */
export type SnapMode =
  | 'endpoint'
  | 'midpoint'
  | 'center'
  | 'nearest'
  | 'intersection'
  | 'orthogonal'
  | 'grid'

export interface SnapOptions {
  modes: SnapMode[]
  tolerance: number
  gridSize?: number
  /** 正交参考点（从该点出发约束 0°/90°） */
  orthogonalOrigin?: Point2D
  /** 拖拽顶点时排除的实体（避免吸到自身） */
  excludeEntityIds?: string[]
  /** 端点捕捉额外容差（cm），与 tolerance 取较大值 */
  endpointTolerance?: number
}

export interface SnapResult {
  point: Point2D
  mode: SnapMode
  entityId?: string
  /** 距光标距离（cm） */
  distance: number
}

/** 视口变换（WCS → 屏幕） */
export interface ViewportTransform {
  scale: number
  offsetX: number
  offsetY: number
}

/** 渲染图元（供 Konva/SVG 消费，与模型分离） */
export type RenderPrimitive =
  | { kind: 'path'; d: string; fill?: string; stroke: string; strokeWidth: number; dash?: number[] }
  | { kind: 'line'; x1: number; y1: number; x2: number; y2: number; stroke: string; strokeWidth: number; dash?: number[] }
  | { kind: 'circle'; cx: number; cy: number; r: number; fill?: string; stroke: string; strokeWidth: number }
  | { kind: 'point'; x: number; y: number; r: number; fill: string }
  | { kind: 'text'; x: number; y: number; text: string; fill: string; fontSize: number }

export interface RenderLayer {
  layerId: string
  layerName: string
  visible: boolean
  primitives: RenderPrimitive[]
}

/** 默认图层 id */
export const DEFAULT_LAYER_IDS = {
  net: 'layer-net',
  seam: 'layer-seam',
  construction: 'layer-construction',
  mirror: 'layer-mirror',
  grain: 'layer-grain',
  annotation: 'layer-annotation',
  notch: 'layer-notch',
  drill: 'layer-drill',
} as const
