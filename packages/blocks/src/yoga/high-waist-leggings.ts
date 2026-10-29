import {
  bodyToCutLength,
  bodyToCutWidth,
  point,
  verticesFromPoints,
  type BlockDefinition,
  type BodyMeasurements,
  type FabricPreset,
  type PatternPiece,
} from '@snapblock/core'

export interface HighWaistLeggingsParams extends Record<string, number> {
  rise: number
  waistbandHeight: number
  legOpening: number
  gussetDepth: number
}

function generateFront(
  m: BodyMeasurements,
  p: HighWaistLeggingsParams,
  fabric: FabricPreset,
): PatternPiece {
  const hipHalf = bodyToCutWidth(m.hip, fabric)
  const waistHalf = bodyToCutWidth(m.waist, fabric)
  const thighHalf = bodyToCutWidth(m.thigh, fabric)
  const legLength = bodyToCutLength(m.inseam + p.rise, fabric)
  const openingHalf = p.legOpening / 2

  const hipY = p.rise
  const crotchY = hipY + p.gussetDepth

  return {
    id: 'front',
    name: '前片',
    grainAngle: 0,
    vertices: verticesFromPoints([
      point(-waistHalf, 0),
      point(waistHalf, 0),
      point(hipHalf, hipY),
      point(thighHalf, crotchY),
      point(openingHalf, legLength),
      point(-openingHalf, legLength),
      point(-thighHalf, crotchY),
      point(-hipHalf, hipY),
    ]),
  }
}

function generateBack(
  m: BodyMeasurements,
  p: HighWaistLeggingsParams,
  fabric: FabricPreset,
): PatternPiece {
  const backHipHalf = bodyToCutWidth(m.hip, fabric) * 1.04
  const backWaistHalf = bodyToCutWidth(m.waist, fabric) * 0.98
  const thighHalf = bodyToCutWidth(m.thigh, fabric) * 1.02
  const legLength = bodyToCutLength(m.inseam + p.rise, fabric)
  const openingHalf = p.legOpening / 2
  const hipY = p.rise
  const crotchY = hipY + p.gussetDepth + 1.5

  return {
    id: 'back',
    name: '后片',
    grainAngle: 0,
    vertices: verticesFromPoints([
      point(-backWaistHalf, 0),
      point(backWaistHalf, 0),
      point(backHipHalf, hipY),
      point(thighHalf, crotchY),
      point(openingHalf, legLength),
      point(-openingHalf, legLength),
      point(-thighHalf, crotchY),
      point(-backHipHalf, hipY),
    ]),
  }
}

function generateWaistband(
  m: BodyMeasurements,
  p: HighWaistLeggingsParams,
  fabric: FabricPreset,
): PatternPiece {
  const waistCut = bodyToCutWidth(m.waist, fabric, false)
  const height = bodyToCutLength(p.waistbandHeight, fabric)

  return {
    id: 'waistband',
    name: '腰头',
    grainAngle: 0,
    vertices: verticesFromPoints([
      point(0, 0),
      point(waistCut, 0),
      point(waistCut, height),
      point(0, height),
    ]),
  }
}

function generateGusset(
  p: HighWaistLeggingsParams,
  fabric: FabricPreset,
): PatternPiece {
  const w = bodyToCutLength(p.gussetDepth * 1.2, fabric)
  const h = bodyToCutLength(p.gussetDepth, fabric)

  return {
    id: 'gusset',
    name: '裆片',
    grainAngle: 45,
    vertices: verticesFromPoints([
      point(-w / 2, 0),
      point(w / 2, 0),
      point(0, h),
    ]),
  }
}

export const highWaistLeggings: BlockDefinition<HighWaistLeggingsParams> = {
  id: 'yoga-high-waist-leggings',
  name: '高腰瑜伽裤',
  category: 'yoga',
  description: '经典高腰 leggings，含前片、后片、腰头、裆片',
  defaultParams: {
    rise: 25,
    waistbandHeight: 8,
    legOpening: 24,
    gussetDepth: 12,
  },
  paramSchema: [
    { key: 'rise', label: '浪高', unit: 'cm', min: 18, max: 35, step: 0.5 },
    { key: 'waistbandHeight', label: '腰头高', unit: 'cm', min: 5, max: 15, step: 0.5 },
    { key: 'legOpening', label: '脚口围', unit: 'cm', min: 18, max: 32, step: 0.5 },
    { key: 'gussetDepth', label: '裆深', unit: 'cm', min: 8, max: 18, step: 0.5 },
  ],
  generate(measurements, params, fabric) {
    return [
      generateFront(measurements, params, fabric),
      generateBack(measurements, params, fabric),
      generateWaistband(measurements, params, fabric),
      generateGusset(params, fabric),
    ]
  },
}
