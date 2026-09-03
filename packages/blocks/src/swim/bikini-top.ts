import {
  bodyToCutWidth,
  bodyToCutLength,
  point,
  verticesFromPoints,
  type BlockDefinition,
  type FabricPreset,
  type PatternPiece,
} from '@snapblock/core'

export interface BikiniTopParams {
  cupWidth: number
  strapWidth: number
  length: number
}

function generateCups(
  bust: number,
  p: BikiniTopParams,
  fabric: FabricPreset,
): PatternPiece[] {
  const half = bodyToCutWidth(bust, fabric) * 0.45
  const h = p.length

  const left: PatternPiece = {
    id: 'cup-left',
    name: '左杯',
    grainAngle: 0,
    vertices: verticesFromPoints([
      point(-half, 0),
      point(0, 0),
      point(0, h),
      point(-half * 0.7, h * 0.85),
    ]),
  }

  const right: PatternPiece = {
    id: 'cup-right',
    name: '右杯',
    grainAngle: 0,
    vertices: verticesFromPoints([
      point(0, 0),
      point(half, 0),
      point(half * 0.7, h * 0.85),
      point(0, h),
    ]),
  }

  return [left, right]
}

export const bikiniTop: BlockDefinition<BikiniTopParams> = {
  id: 'swim-bikini-top',
  name: '比基尼上衣',
  category: 'swimwear',
  description: '三角杯比基尼上衣，左右杯片',
  defaultParams: {
    cupWidth: 12,
    strapWidth: 1.5,
    length: 14,
  },
  paramSchema: [
    { key: 'cupWidth', label: '杯宽', unit: 'cm', min: 8, max: 18, step: 0.5 },
    { key: 'strapWidth', label: '绑带宽', unit: 'cm', min: 1, max: 4, step: 0.5 },
    { key: 'length', label: '杯高', unit: 'cm', min: 10, max: 20, step: 0.5 },
  ],
  generate(measurements, params, fabric) {
    const bust = measurements.bust || (measurements.waist + measurements.hip) / 2
    return generateCups(bust, params, fabric)
  },
}
