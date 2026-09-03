import { DEFAULT_LAYER_IDS } from './types.js'

/**
 * AAMA / ASTM D6673 图层号（服装 DXF 交换标准）
 * @see https://support.romans-cad.com/support/solutions/articles/12000047368-aama-layer-convention
 */
export const AAMA_LAYER = {
  boundary: 1,
  turnPoints: 2,
  curvePoints: 3,
  notches: 4,
  gradeReference: 5,
  mirrorLine: 6,
  grainLine: 7,
  internalLine: 8,
  stripeLine: 9,
  plaidLine: 10,
  internalCutout: 11,
  drillHoles: 13,
  sewLine: 14,
  annotation: 15,
} as const

export type AamaLayerNumber = (typeof AAMA_LAYER)[keyof typeof AAMA_LAYER]

/** SnapBlock 内部图层 id → AAMA 图层号 */
export const INTERNAL_TO_AAMA: Record<string, number> = {
  [DEFAULT_LAYER_IDS.seam]: AAMA_LAYER.boundary,
  [DEFAULT_LAYER_IDS.net]: AAMA_LAYER.sewLine,
  [DEFAULT_LAYER_IDS.notch]: AAMA_LAYER.notches,
  [DEFAULT_LAYER_IDS.grain]: AAMA_LAYER.grainLine,
  [DEFAULT_LAYER_IDS.construction]: AAMA_LAYER.internalLine,
  [DEFAULT_LAYER_IDS.mirror]: AAMA_LAYER.mirrorLine,
  [DEFAULT_LAYER_IDS.drill]: AAMA_LAYER.drillHoles,
  [DEFAULT_LAYER_IDS.annotation]: AAMA_LAYER.annotation,
}

/** AAMA 图层号 → SnapBlock 内部图层 id（导入 / 渲染回读） */
export const AAMA_TO_INTERNAL: Record<number, string> = {
  [AAMA_LAYER.boundary]: DEFAULT_LAYER_IDS.seam,
  [AAMA_LAYER.sewLine]: DEFAULT_LAYER_IDS.net,
  [AAMA_LAYER.notches]: DEFAULT_LAYER_IDS.notch,
  [AAMA_LAYER.grainLine]: DEFAULT_LAYER_IDS.grain,
  [AAMA_LAYER.internalLine]: DEFAULT_LAYER_IDS.construction,
  [AAMA_LAYER.mirrorLine]: DEFAULT_LAYER_IDS.mirror,
  [AAMA_LAYER.drillHoles]: DEFAULT_LAYER_IDS.drill,
  [AAMA_LAYER.annotation]: DEFAULT_LAYER_IDS.annotation,
  [AAMA_LAYER.internalCutout]: DEFAULT_LAYER_IDS.construction,
}

export function internalLayerToAama(layerId: string): number | undefined {
  return INTERNAL_TO_AAMA[layerId]
}

export function aamaLayerToInternal(aamaNumber: number): string | undefined {
  return AAMA_TO_INTERNAL[aamaNumber]
}

export function aamaLayerName(aamaNumber: number): string {
  const names: Record<number, string> = {
    [AAMA_LAYER.boundary]: 'Boundary_Line',
    [AAMA_LAYER.turnPoints]: 'Turn_Points',
    [AAMA_LAYER.curvePoints]: 'Curve_Points',
    [AAMA_LAYER.notches]: 'Notches',
    [AAMA_LAYER.gradeReference]: 'Grade_Reference_Line',
    [AAMA_LAYER.mirrorLine]: 'Mirror_Line',
    [AAMA_LAYER.grainLine]: 'Grain_Line',
    [AAMA_LAYER.internalLine]: 'Internal_Line',
    [AAMA_LAYER.drillHoles]: 'Drill_Holes',
    [AAMA_LAYER.sewLine]: 'Sew_Line',
    [AAMA_LAYER.annotation]: 'TEXT',
  }
  return names[aamaNumber] ?? `Layer_${aamaNumber}`
}
