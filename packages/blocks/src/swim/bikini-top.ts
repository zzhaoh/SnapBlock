import {
  bodyToCutWidth,
  structurePoint,
  vertexAt,
  type BlockDefinition,
  type FabricPreset,
  type PathVertex,
  type PatternPiece,
  type StructurePoint,
} from '@snapblock/core'

export interface BikiniTopParams extends Record<string, number> {
  cupWidth: number
  strapWidth: number
  neckTieLength: number
  underbustTieLength: number
  length: number
}

function cupScale(bust: number, fabric: FabricPreset): number {
  return bodyToCutWidth(bust, fabric) / 40
}

/**
 * 三角杯：外底 → 中底 → 顶点（CCW）
 * 底边、内边直线；外侧边 apex→外底 为凸弧
 */
function buildCupVertices(
  side: 'left' | 'right',
  w: number,
  h: number,
  prefix: string,
): { structurePoints: StructurePoint[]; vertices: PathVertex[] } {
  const sign = side === 'left' ? -1 : 1
  const outerX = sign * w

  const structurePoints: StructurePoint[] = [
    structurePoint(`${prefix}-outer`, '外底', outerX, 0),
    structurePoint(`${prefix}-center`, '中底', 0, 0),
    structurePoint(`${prefix}-apex`, '顶点', 0, h),
  ]

  const [outer, center, apex] = structurePoints

  // 凸弧控制点：沿 apex→外底 弦线偏向外侧（sign 方向）
  const vertices: PathVertex[] = [
    {
      ...vertexAt(outer, outer.id),
      handleIn: { x: sign * w * 0.9, y: h * 0.05 },
    },
    vertexAt(center, center.id),
    {
      ...vertexAt(apex, apex.id),
      outgoing: 'cubic',
      handleOut: { x: sign * w * 0.58, y: h * 0.55 },
    },
  ]

  return { structurePoints, vertices }
}

function generateCups(
  bust: number,
  p: BikiniTopParams,
  fabric: FabricPreset,
): PatternPiece[] {
  const scale = cupScale(bust, fabric)
  const w = p.cupWidth * scale
  const h = p.length

  const left = buildCupVertices('left', w, h, 'left')
  const right = buildCupVertices('right', w, h, 'right')

  return [
    {
      id: 'cup-left',
      name: '左杯',
      grainAngle: 0,
      structurePoints: left.structurePoints,
      vertices: left.vertices,
    },
    {
      id: 'cup-right',
      name: '右杯',
      grainAngle: 0,
      structurePoints: right.structurePoints,
      vertices: right.vertices,
    },
  ]
}

export const bikiniTop: BlockDefinition<BikiniTopParams> = {
  id: 'swim-bikini-top',
  name: '比基尼上衣',
  category: 'swimwear',
  description: '三角系脖比基尼上衣，凸弧侧缘杯片',
  defaultParams: {
    cupWidth: 12,
    strapWidth: 2.4,
    neckTieLength: 55, underbustTieLength: 140,
    length: 14,
  },
  paramSchema: [
    { key: 'neckTieLength', label: '挂脖带毛裁长', unit: 'cm', min: 30, max: 80, step: 1 },
    { key: 'underbustTieLength', label: '下围绳毛裁长', unit: 'cm', min: 90, max: 180, step: 1 },
    { key: 'cupWidth', label: '杯宽', unit: 'cm', min: 8, max: 18, step: 0.5 },
    { key: 'strapWidth', label: '绑带毛裁宽', unit: 'cm', min: 1, max: 4, step: 0.5 },
    { key: 'length', label: '杯高', unit: 'cm', min: 10, max: 20, step: 0.5 },
  ],
  generate(measurements, params, fabric) {
    const bust = measurements.bust || (measurements.waist + measurements.hip) / 2
    const cups = generateCups(bust, params, fabric)
    const ties = [params.neckTieLength ?? 55, params.neckTieLength ?? 55, params.underbustTieLength ?? 140]
    return [...cups, ...cups.map(cup => ({...cup, id: `${cup.id}-lining`, name: `${cup.name}里布`})),
      ...ties.map((length, i): PatternPiece => ({
        id: `top-tie-${i}`, name: i === 2 ? '下围抽绳（毛裁）' : `挂脖带${i+1}（毛裁）`, defaultSeamAllowance: 0,
        vertices: [{x:0,y:0},{x:length,y:0},{x:length,y:params.strapWidth},{x:0,y:params.strapWidth}],
      }))]

  },
}
