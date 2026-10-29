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

export interface BikiniBottomParams extends Record<string, number> {
  waistHeight: number
  legCutDepth: number
  sideTieWidth: number
  crotchWidth: number
  frontRise: number
  backRise: number
  tieLength: number
  liningScale: number
}

interface PanelSpec {
  id: string
  name: string
  widthFactor: number
  waistDipFactor: number
  legFactor: number
}

const FRONT_SPEC: PanelSpec = {
  id: 'front',
  name: '前片',
  widthFactor: 0.46,
  waistDipFactor: 1,
  legFactor: 1,
}

const BACK_SPEC: PanelSpec = {
  id: 'back',
  name: '后片',
  widthFactor: 0.42,
  waistDipFactor: 0.55,
  legFactor: 0.88,
}

function buildTieSidePanel(
  hip: number,
  p: BikiniBottomParams,
  fabric: FabricPreset,
  spec: PanelSpec,
): PatternPiece {
  const halfWidth = bodyToCutWidth(hip, fabric) * spec.widthFactor
  const height = spec.id === 'front' ? (p.frontRise ?? 22) : (p.backRise ?? 25)
  const crotch = (p.crotchWidth ?? 6) / 2
  const dip = Math.min(p.waistHeight * 0.28, 3.8) * spec.waistDipFactor
  const legY = Math.min(height * 0.65, p.legCutDepth * 0.5)
  const structurePoints: StructurePoint[] = [
    structurePoint(`${spec.id}-waist-left`, '腰左', -halfWidth, 0),
    structurePoint(`${spec.id}-waist-center`, '腰中', 0, dip),
    structurePoint(`${spec.id}-waist-right`, '腰右', halfWidth, 0),
    structurePoint(`${spec.id}-side-right`, '侧右', halfWidth, 1.2),
    structurePoint(`${spec.id}-crotch-right`, '裆右', crotch, height),
    structurePoint(`${spec.id}-crotch-left`, '裆左', -crotch, height),
    structurePoint(`${spec.id}-side-left`, '侧左', -halfWidth, 1.2),
  ]
  const vertices: PathVertex[] = structurePoints.map(sp => vertexAt(sp, sp.id))
  Object.assign(vertices[0]!, { outgoing: 'cubic', handleOut: {x:-halfWidth*.55,y:dip*.7} })
  Object.assign(vertices[1]!, { outgoing: 'cubic', handleIn: {x:-halfWidth*.25,y:dip}, handleOut: {x:halfWidth*.25,y:dip} })
  Object.assign(vertices[2]!, { handleIn: {x:halfWidth*.55,y:dip*.7} })
  Object.assign(vertices[3]!, { outgoing: 'cubic', handleOut: {x:halfWidth*.6,y:legY} })
  Object.assign(vertices[4]!, { handleIn: {x:crotch,y:height*.75} })
  Object.assign(vertices[5]!, { outgoing: 'cubic', handleOut: {x:-crotch,y:height*.75} })
  Object.assign(vertices[6]!, { handleIn: {x:-halfWidth*.6,y:legY} })

  return {
    id: spec.id,
    name: spec.name,
    grainAngle: 0,
    structurePoints,
    vertices,
  }
}

function generateLining(main: PatternPiece, id: string, name: string, shrink = 1): PatternPiece {

  return {
    id,
    name,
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
  description: '侧系带三角比基尼下装，凹弧腰头与高剪腿口',
  defaultParams: {
    waistHeight: 12,
    legCutDepth: 18,
    sideTieWidth: 2,
    crotchWidth: 6, frontRise: 22, backRise: 25, tieLength: 45, liningScale: 1,
  },
  paramSchema: [
    { key: 'crotchWidth', label: '裆宽', unit: 'cm', min: 4, max: 10, step: 0.5 },
    { key: 'frontRise', label: '前裆长', unit: 'cm', min: 16, max: 35, step: 0.5 },
    { key: 'backRise', label: '后裆长', unit: 'cm', min: 18, max: 38, step: 0.5 },
    { key: 'tieLength', label: '侧带毛裁长度', unit: 'cm', min: 25, max: 70, step: 1 },
    { key: 'liningScale', label: '里布比例（1为同形）', unit: 'ratio', min: 0.9, max: 1, step: 0.01 },
    { key: 'waistHeight', label: '腰高', unit: 'cm', min: 8, max: 18, step: 0.5 },
    { key: 'legCutDepth', label: '腿口深度', unit: 'cm', min: 12, max: 26, step: 0.5 },
    { key: 'sideTieWidth', label: '绑带毛裁宽', unit: 'cm', min: 1, max: 4, step: 0.5 },
  ],
  generate(measurements, params, fabric) {
    const front = buildTieSidePanel(measurements.hip, params, fabric, FRONT_SPEC)
    const back = buildTieSidePanel(measurements.hip, params, fabric, BACK_SPEC)
    const width = params.sideTieWidth
    const length = params.tieLength ?? 45
    return [
      ...Array.from({length: 4}, (_, i): PatternPiece => ({
        id: `side-tie-${i}`, name: `侧系带${i+1}（毛裁）`, defaultSeamAllowance: 0,
        vertices: [{x:0,y:0},{x:length,y:0},{x:length,y:width},{x:0,y:width}],
      })),
      front,
      back,
      generateLining(front, 'front-lining', '前里', params.liningScale ?? 1),
      generateLining(back, 'back-lining', '后里', params.liningScale ?? 1),
    ]
  },
}
