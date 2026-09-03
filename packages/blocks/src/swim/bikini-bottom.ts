import {
  bodyToCutWidth,
  structurePoint,
  vertexAt,
  type BlockDefinition,
  type FabricPreset,
  type PatternPiece,
  type StructurePoint,
} from '@snapblock/core'

export interface BikiniBottomParams {
  waistHeight: number
  legCutDepth: number
  sideTieWidth: number
}

function generateMainPiece(
  hip: number,
  p: BikiniBottomParams,
  fabric: FabricPreset,
): PatternPiece {
  const halfWidth = bodyToCutWidth(hip, fabric) * 0.95
  const height = p.waistHeight + p.legCutDepth

  const structurePoints: StructurePoint[] = [
    structurePoint('waist-left', '腰左', -halfWidth, 0),
    structurePoint('waist-right', '腰右', halfWidth, 0),
    structurePoint('hip-right', '臀右', halfWidth * 0.85, p.waistHeight),
    structurePoint('crotch', '裆底', 0, height),
    structurePoint('hip-left', '臀左', -halfWidth * 0.85, p.waistHeight),
  ]

  const vertices = structurePoints.map((sp) => vertexAt(sp, sp.id))

  return {
    id: 'main',
    name: '主片',
    grainAngle: 0,
    structurePoints,
    vertices,
  }
}

function generateLining(
  hip: number,
  p: BikiniBottomParams,
  fabric: FabricPreset,
): PatternPiece {
  const main = generateMainPiece(hip, p, fabric)
  const shrink = 0.92

  return {
    id: 'lining',
    name: '里布',
    grainAngle: 0,
    structurePoints: main.structurePoints?.map((sp) => ({
      ...sp,
      id: `lining-${sp.id}`,
      label: `里-${sp.label}`,
      x: sp.x * shrink,
      y: sp.y * shrink,
    })),
    vertices: main.vertices.map((v) => ({
      ...v,
      x: v.x * shrink,
      y: v.y * shrink,
      structurePointId: v.structurePointId ? `lining-${v.structurePointId}` : undefined,
      ...(v.handleIn ? { handleIn: { x: v.handleIn.x * shrink, y: v.handleIn.y * shrink } } : {}),
      ...(v.handleOut ? { handleOut: { x: v.handleOut.x * shrink, y: v.handleOut.y * shrink } } : {}),
    })),
  }
}

export const bikiniBottom: BlockDefinition<BikiniBottomParams> = {
  id: 'swim-bikini-bottom',
  name: '比基尼下装',
  category: 'swimwear',
  description: '经典三角比基尼下装，含主片与里布',
  defaultParams: {
    waistHeight: 12,
    legCutDepth: 18,
    sideTieWidth: 2,
  },
  paramSchema: [
    { key: 'waistHeight', label: '腰高', unit: 'cm', min: 8, max: 18, step: 0.5 },
    { key: 'legCutDepth', label: '腿口深度', unit: 'cm', min: 12, max: 26, step: 0.5 },
    { key: 'sideTieWidth', label: '绑带宽', unit: 'cm', min: 1, max: 4, step: 0.5 },
  ],
  generate(measurements, params, fabric) {
    return [
      generateMainPiece(measurements.hip, params, fabric),
      generateLining(measurements.hip, params, fabric),
    ]
  },
}
