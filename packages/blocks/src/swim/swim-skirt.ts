import {
  bodyToCutWidth,
  type BlockDefinition,
  type FabricPreset,
  type PathVertex,
  type PatternPiece,
} from '@snapblock/core'

export interface SwimSkirtParams extends Record<string, number> {
  waistHeight: number
  hemWidth: number
  length: number
  hipEase: number
  sideVent: number
  wrapOverlap: number
  tieLength: number
}

function waistArc(halfWaist: number, waistCurve: number, hipDrop: number): PathVertex[] {
  return [
    { x: -halfWaist, y: 0 },
    { x: -halfWaist * 0.55, y: hipDrop },
    { x: 0, y: -waistCurve },
    { x: halfWaist * 0.55, y: hipDrop },
    { x: halfWaist, y: 0 },
  ]
}

function generateFrontPanel(
  hip: number,
  p: SwimSkirtParams,
  fabric: FabricPreset,
): PatternPiece {
  const halfWaist = bodyToCutWidth(hip, fabric) * 0.48
  const halfHem = p.hemWidth / 2
  const waistCurve = p.waistHeight * 0.12
  const hipDrop = p.waistHeight * 0.35
  const vent = p.sideVent
  const len = p.length
  const wrap = p.wrapOverlap

  const vertices: PathVertex[] = [
    ...waistArc(halfWaist, waistCurve, hipDrop),
    {
      x: halfHem + wrap,
      y: len - vent,
      outgoing: 'quadratic',
      handleOut: { x: halfHem + wrap * 0.55, y: len - vent * 0.25 },
    },
    { x: halfHem * 0.92, y: len },
    {
      x: -halfHem,
      y: len,
      outgoing: 'quadratic',
      handleOut: { x: -halfHem * 0.88, y: len - vent * 0.35 },
    },
    { x: -halfWaist - wrap * 0.2, y: len - vent * 0.5 },
  ]

  return { id: 'front', name: '前裙片', grainAngle: 0, vertices }
}

function generateBackPanel(
  hip: number,
  p: SwimSkirtParams,
  fabric: FabricPreset,
): PatternPiece {
  const halfWaist = bodyToCutWidth(hip, fabric) * 0.5 + p.hipEase * 0.25
  const halfHem = p.hemWidth / 2 + p.hipEase * 0.12
  const waistCurve = p.waistHeight * 0.08
  const hipDrop = p.waistHeight * 0.45
  const vent = p.sideVent
  const len = p.length

  const vertices: PathVertex[] = [
    ...waistArc(halfWaist, waistCurve, hipDrop).map((v, i, arr) => {
      if (i === Math.floor(arr.length / 2)) {
        return {
          ...v,
          outgoing: 'quadratic' as const,
          handleOut: { x: v.x + 2.5, y: v.y + hipDrop * 0.35 },
        }
      }
      return { ...v }
    }),
    {
      x: halfHem,
      y: len - vent,
      outgoing: 'quadratic',
      handleOut: { x: halfHem * 0.9, y: len - vent * 0.2 },
    },
    { x: halfHem * 0.86, y: len },
    {
      x: -halfHem * 0.86,
      y: len,
      outgoing: 'quadratic',
      handleOut: { x: -halfHem, y: len - vent * 0.25 },
    },
    { x: -halfHem, y: len - vent * 0.65 },
  ]

  return { id: 'back', name: '后裙片', grainAngle: 0, vertices }
}

function generateWaistband(hip: number, p: SwimSkirtParams, fabric: FabricPreset): PatternPiece {
  const total = bodyToCutWidth(hip, fabric) + p.hipEase + 4
  return {
    id: 'waistband',
    name: '腰头',
    grainAngle: 0,
    vertices: [
      { x: 0, y: 0 },
      { x: total, y: 0 },
      { x: total, y: p.waistHeight },
      { x: 0, y: p.waistHeight },
    ],
  }
}

function generateTie(length: number, id: string, name: string): PatternPiece {
  const w = 2.2
  return {
    id,
    name,
    grainAngle: 0,
    vertices: [
      { x: 0, y: 0 },
      { x: length, y: 0 },
      { x: length, y: w },
      { x: 0, y: w },
    ],
  }
}

export const swimSkirt: BlockDefinition<SwimSkirtParams> = {
  id: 'swim-skirt',
  name: '泳装裙',
  category: 'swimwear',
  description: '裹式泳装裙：前/后裙片、腰头与绑带，弧形腰线与侧衩',
  defaultParams: {
    waistHeight: 10,
    hemWidth: 72,
    length: 30,
    hipEase: 4,
    sideVent: 6,
    wrapOverlap: 8,
    tieLength: 42,
  },
  paramSchema: [
    { key: 'waistHeight', label: '腰头高', unit: 'cm', min: 6, max: 16, step: 0.5 },
    { key: 'hemWidth', label: '下摆宽', unit: 'cm', min: 50, max: 110, step: 1 },
    { key: 'length', label: '裙长', unit: 'cm', min: 18, max: 45, step: 0.5 },
    { key: 'hipEase', label: '臀松量', unit: 'cm', min: 0, max: 12, step: 0.5 },
    { key: 'sideVent', label: '侧衩深', unit: 'cm', min: 0, max: 14, step: 0.5 },
    { key: 'wrapOverlap', label: '裹围量', unit: 'cm', min: 0, max: 18, step: 0.5 },
    { key: 'tieLength', label: '绑带长', unit: 'cm', min: 28, max: 60, step: 1 },
  ],
  generate(measurements, params, fabric) {
    return [
      generateFrontPanel(measurements.hip, params, fabric),
      generateBackPanel(measurements.hip, params, fabric),
      generateWaistband(measurements.hip, params, fabric),
      generateTie(params.tieLength, 'tie-left', '绑带左'),
      generateTie(params.tieLength, 'tie-right', '绑带右'),
    ]
  },
}
