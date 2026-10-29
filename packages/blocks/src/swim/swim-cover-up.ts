import {
  bodyToCutLength,
  bodyToCutWidth,
  point,
  verticesFromPoints,
  type BlockDefinition,
  type FabricPreset,
  type PatternPiece,
} from '@snapblock/core'

export interface SwimCoverUpParams extends Record<string, number> {
  bodyLength: number
  sleeveLength: number
  hemEase: number
}

function generateCoverUp(
  hip: number,
  p: SwimCoverUpParams,
  fabric: FabricPreset,
): PatternPiece[] {
  const halfBody = bodyToCutWidth(hip, fabric) * 0.55 + p.hemEase
  const len = bodyToCutLength(p.bodyLength, fabric)
  const sleeve = p.sleeveLength

  const body: PatternPiece = {
    id: 'body',
    name: '身片',
    grainAngle: 0,
    vertices: verticesFromPoints([
      point(-halfBody, 0),
      point(halfBody, 0),
      point(halfBody * 1.05, len),
      point(-halfBody * 1.05, len),
    ]),
  }

  const sleevePiece: PatternPiece = {
    id: 'sleeve',
    name: '袖片',
    grainAngle: 0,
    vertices: verticesFromPoints([
      point(0, 0),
      point(sleeve * 0.8, 0),
      point(sleeve * 0.6, sleeve),
      point(0, sleeve * 0.9),
    ]),
  }

  return [body, sleevePiece]
}

export const swimCoverUp: BlockDefinition<SwimCoverUpParams> = {
  id: 'swim-cover-up',
  name: '泳装外套',
  category: 'swimwear',
  description: '轻薄开衫式泳装外搭，含身片与袖片',
  defaultParams: {
    bodyLength: 55,
    sleeveLength: 18,
    hemEase: 8,
  },
  paramSchema: [
    { key: 'bodyLength', label: '身长', unit: 'cm', min: 40, max: 75, step: 1 },
    { key: 'sleeveLength', label: '袖长', unit: 'cm', min: 10, max: 30, step: 0.5 },
    { key: 'hemEase', label: '下摆松量', unit: 'cm', min: 0, max: 20, step: 1 },
  ],
  generate(measurements, params, fabric) {
    return generateCoverUp(measurements.hip, params, fabric)
  },
}
