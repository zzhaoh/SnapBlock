import type { CadEntity } from './cad/types.js'

/** 2D 坐标点（单位：cm） */
export interface Point2D {
  x: number
  y: number
}

/** 松量模式：负松量（针织贴身）、正松量（梭织宽松）、无 */
export type EaseMode = 'negative' | 'positive' | 'none'

/** 松量策略（与面料配合，可被项目/服装覆盖） */
export interface EasePolicy {
  mode: EaseMode
  /**
   * 负松量：比例 0~1（0.15 = 成衣围度缩小 15%）
   * 正松量：若未设 absoluteCm，则按人体围度 × ratio 加放
   */
  ratio: number
  /** 正松量绝对加放（cm，全围）；优先于 ratio */
  absoluteCm?: number
}

/** 弹性面料预设 */
export interface FabricPreset {
  id: string
  name: string
  /** 横向拉伸率，0.75 表示可拉至原长的 175% */
  stretchWidth: number
  /** 纵向拉伸率 */
  stretchLength: number
  /**
   * 负松量比例（兼容旧数据）
   * 当 ease.mode === 'negative' 时与 ease.ratio 同步使用
   */
  negativeEase: number
  /** 松量策略；缺省时按 negativeEase 视为负松量 */
  ease?: EasePolicy
}

/** 人体净尺寸（cm） */
export interface BodyMeasurements {
  /** 身高 */
  height: number
  /** 颈围 */
  neck: number
  /** 胸围 / 胸上围 */
  bust: number
  /** 腰围 */
  waist: number
  /** 臀围 */
  hip: number
  /** 大腿围 */
  thigh: number
  /** 膝围 */
  knee: number
  /** 肩宽 */
  shoulder: number
  /** 背长（后颈点到腰） */
  backLength: number
  /** 臂长 / 袖长参考 */
  armLength: number
  /** 内长（裤） */
  inseam: number
}

/** 人体尺寸字段元数据（供 UI / 校验） */
export const MEASUREMENT_FIELDS: {
  key: keyof BodyMeasurements
  label: string
  min: number
  max: number
  step: number
  group: 'body' | 'torso' | 'limb'
}[] = [
  { key: 'height', label: '身高', min: 140, max: 200, step: 0.5, group: 'body' },
  { key: 'neck', label: '颈围', min: 28, max: 50, step: 0.5, group: 'torso' },
  { key: 'bust', label: '胸围', min: 70, max: 130, step: 0.5, group: 'torso' },
  { key: 'waist', label: '腰围', min: 50, max: 120, step: 0.5, group: 'torso' },
  { key: 'hip', label: '臀围', min: 70, max: 140, step: 0.5, group: 'torso' },
  { key: 'shoulder', label: '肩宽', min: 30, max: 55, step: 0.5, group: 'torso' },
  { key: 'backLength', label: '背长', min: 30, max: 50, step: 0.5, group: 'torso' },
  { key: 'thigh', label: '大腿围', min: 40, max: 80, step: 0.5, group: 'limb' },
  { key: 'knee', label: '膝围', min: 28, max: 55, step: 0.5, group: 'limb' },
  { key: 'armLength', label: '臂长', min: 45, max: 70, step: 0.5, group: 'limb' },
  { key: 'inseam', label: '内长', min: 55, max: 95, step: 0.5, group: 'limb' },
]

/** 边的曲线类型（从该顶点出发到下一点） */
export type CurveMode = 'line' | 'quadratic' | 'cubic' | 'arc' | 'spline'

/** 画布曲线绘制模式（含仅 UI 的点选曲线） */
export type CurveDrawMode = CurveMode | 'pointPickCurve'

export const CURVE_MODE_OPTIONS: { id: CurveMode; label: string }[] = [
  { id: 'line', label: '直线' },
  { id: 'quadratic', label: '二次贝塞尔' },
  { id: 'cubic', label: '三次贝塞尔' },
  { id: 'arc', label: '圆弧' },
  { id: 'spline', label: '样条' },
]

/** 工具栏曲线类型（含点选曲线） */
export const CURVE_DRAW_MODE_OPTIONS: { id: CurveDrawMode; label: string }[] = [
  ...CURVE_MODE_OPTIONS,
  { id: 'pointPickCurve', label: '点选曲线' },
]

/** 命名结构点（公式打版的骨架点） */
export interface StructurePoint {
  id: string
  label: string
  x: number
  y: number
  /** 锁定后公式重算不覆盖坐标 */
  locked?: boolean
  /** 可选：来源公式标识 */
  formulaId?: string
}

/** 路径顶点（锚点 + 边曲线参数，绝对坐标 cm） */
export interface PathVertex {
  x: number
  y: number
  /** 绑定的结构点 id，便于公式重算与对称 */
  structurePointId?: string
  /** 从本顶点出发边的曲线类型，默认 line */
  outgoing?: CurveMode
  /** 三次：入向控制点；二次：不使用 */
  handleIn?: Point2D
  /** 三次：出向控制点；二次：唯一控制点 */
  handleOut?: Point2D
  /** 圆弧：弓高系数 tan(θ/4)，正=逆时针弧 */
  arcBulge?: number
}

/** 裁片 */
export interface PatternPiece {
  id: string
  name: string
  /** 闭合路径顶点，逆时针 */
  vertices: PathVertex[]
  /** 命名结构点表（可与 vertices[].structurePointId 对应） */
  structurePoints?: StructurePoint[]
  /** 布纹线角度（度） */
  grainAngle?: number
  /** 逐边 Even 缝份（cm）；未列出的边使用 defaultSeamAllowance 或全局默认 */
  edgeSeamAllowances?: EdgeSeamAllowance[]
  /** 本片默认缝份，覆盖全局但仍可被 edgeSeamAllowances 覆盖 */
  defaultSeamAllowance?: number
}

/** 单边缝份 override（Even 模式） */
export interface EdgeSeamAllowance {
  edgeIndex: number
  valueCm: number
}

/** 版型块生成结果 */
export interface PatternResult {
  blockId: string
  blockName: string
  pieces: PatternPiece[]
  meta: {
    fabricId: string
    measurements: BodyMeasurements
  }
}

/** 版型块参数（各 block 自定义） */
export type BlockParams = Record<string, number>


/** 项目内单件服装（绑定一个版型块 + 独立参数/编辑状态） */
export const CUSTOM_PATTERN_BLOCK_ID = 'custom-pattern'

export interface ConstructionNotes {
  notes: string[]
  pieces: { id: string; cutCount: number; material: string; notes: string[] }[]
  seams: {
    a: { pieceId: string; edges: number[] }
    b: { pieceId: string; edges: number[] }
    ratio: number
    toleranceCm: number
    note: string
  }[]
}

export interface GarmentItem {
  id: string
  /** 显示名，如「上衣」「下衣」 */
  label: string
  blockId: string
  params: BlockParams
  fabricId: string
  /** null 表示尚未布局，切换时用生成结果同步 */
  editablePieces: PatternPiece[] | null
  /** 手动画线/基础图形（非裁片） */
  draftEntities?: CadEntity[] | null
  isUserEdited: boolean
  /** 生成时的工艺说明；手动改变裁片后需重新核对，不能视为实时配缝结果。 */
  construction?: ConstructionNotes
  historyPast: PatternPiece[][]
  historyFuture: PatternPiece[][]
}

/** 打版项目：共享人体尺寸，包含多件服装 */
export interface Project {
  id: string
  name: string
  measurements: BodyMeasurements
  garments: GarmentItem[]
  createdAt: string
  updatedAt: string
}

/** 泳装系列默认服装清单 */
export const SWIM_COLLECTION_GARMENT_LABELS = ['上衣', '下衣', '裙子', '外套'] as const

export const SWIM_COLLECTION_BLOCK_IDS = [
  'swim-bikini-top',
  'swim-bikini-bottom',
  'swim-skirt',
  'swim-cover-up',
] as const

/** 泳装系列：服装名称 → 版型块 id（避免索引错位） */
export const SWIM_COLLECTION_BLOCK_BY_LABEL = Object.fromEntries(
  SWIM_COLLECTION_GARMENT_LABELS.map((label, index) => [
    label,
    SWIM_COLLECTION_BLOCK_IDS[index]!,
  ]),
) as Record<(typeof SWIM_COLLECTION_GARMENT_LABELS)[number], string>

/** 版型块定义 */
export interface BlockDefinition<TParams extends BlockParams = BlockParams> {
  id: string
  name: string
  category: 'swimwear' | 'yoga'
  description: string
  defaultParams: TParams
  paramSchema: ParamField[]
  generate: (
    measurements: BodyMeasurements,
    params: TParams,
    fabric: FabricPreset,
  ) => PatternPiece[]
}

export interface ParamField {
  key: string
  label: string
  unit: 'cm' | 'ratio' | 'deg'
  min: number
  max: number
  step: number
}

export const DEFAULT_FABRICS: FabricPreset[] = [
  {
    id: 'nylon-spandex-75',
    name: '尼龙氨纶 75/40',
    stretchWidth: 0.75,
    stretchLength: 0.4,
    negativeEase: 0.15,
    ease: { mode: 'negative', ratio: 0.15 },
  },
  {
    id: 'nylon-spandex-compression',
    name: '高弹压缩面料',
    stretchWidth: 0.65,
    stretchLength: 0.35,
    negativeEase: 0.22,
    ease: { mode: 'negative', ratio: 0.22 },
  },
  {
    id: 'swim-dual',
    name: '泳装双面布',
    stretchWidth: 0.7,
    stretchLength: 0.45,
    negativeEase: 0.12,
    ease: { mode: 'negative', ratio: 0.12 },
  },
  {
    id: 'woven-cotton',
    name: '梭织棉（正松量示意）',
    stretchWidth: 1,
    stretchLength: 1,
    negativeEase: 0,
    ease: { mode: 'positive', ratio: 0, absoluteCm: 4 },
  },
]

export const DEFAULT_MEASUREMENTS: BodyMeasurements = {
  height: 165,
  neck: 34,
  bust: 86,
  waist: 68,
  hip: 92,
  thigh: 54,
  knee: 36,
  shoulder: 38,
  backLength: 38,
  armLength: 56,
  inseam: 72,
}

/** 将可能缺字段的旧尺寸补全为完整 BodyMeasurements */
export function normalizeMeasurements(
  partial: Partial<BodyMeasurements> | null | undefined,
): BodyMeasurements {
  return { ...DEFAULT_MEASUREMENTS, ...(partial ?? {}) }
}

/** 解析面料松量策略（兼容仅有 negativeEase 的旧数据） */
export function resolveEasePolicy(fabric: FabricPreset): EasePolicy {
  if (fabric.ease) return fabric.ease
  return { mode: 'negative', ratio: fabric.negativeEase }
}
