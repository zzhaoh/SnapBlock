/** 顶部标尺高度（px） */
export const RULER_H_SIZE = 24

/** 左侧标尺宽度（px），需容纳如 -100 等负三位数 */
export const RULER_V_SIZE = 36

/** 相邻刻度标签至少间隔多少像素（大步长时） */
export const MIN_RULER_LABEL_PX = 52

/** 1 cm 刻度在屏幕上至少这么宽才显示数字（最大缩放约 20px/cm，仍可读） */
export const MIN_PX_PER_CM_LABEL = 18

/** 细网格线间距小于此值（px）时隐藏，避免缩小时糊成一片 */
export const MIN_MINOR_GRID_PX = 6

const STEP_MULTIPLIERS = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000] as const

/** 根据缩放计算合适的刻度步长（cm），保证与 gridSize 对齐 */
export function computeRulerStepCm(gridSizeCm: number, scalePxPerCm: number): number {
  const gs = Math.max(gridSizeCm, 0.1)
  const scale = Math.max(scalePxPerCm, 1e-6)

  // 放大足够时：每 1 cm（1 个网格）显示刻度数字
  if (gs * scale >= MIN_PX_PER_CM_LABEL) {
    return gs
  }

  const minStepCm = MIN_RULER_LABEL_PX / scale
  for (const m of STEP_MULTIPLIERS) {
    const step = gs * m
    if (step >= minStepCm - 1e-9) return step
  }
  return gs * STEP_MULTIPLIERS[STEP_MULTIPLIERS.length - 1]
}

/** 加粗主网格线步长：1 cm 数字模式下仍每 5 cm 加粗，便于读数 */
export function computeMajorGridStepCm(gridSizeCm: number, labelStepCm: number): number {
  const gs = Math.max(gridSizeCm, 0.1)
  if (labelStepCm <= gs * 1.001) {
    return gs * 5
  }
  return labelStepCm
}

function minLabelSpacingPx(stepCm: number, scalePxPerCm: number): number {
  const px = stepCm * Math.max(scalePxPerCm, 1e-6)
  return Math.min(MIN_RULER_LABEL_PX, px * 0.92)
}

export function formatRulerLabel(cm: number): string {
  const rounded = Math.round(cm)
  if (Math.abs(cm - rounded) < 1e-4) return `${rounded}`
  return cm.toFixed(1)
}

/** 该坐标是否为加粗主网格线 / 刻度线 */
export function isMajorGridLine(coord: number, labelStepCm: number): boolean {
  if (labelStepCm <= 0) return false
  const rem = Math.abs(((coord % labelStepCm) + labelStepCm) % labelStepCm)
  return rem < 1e-4 || Math.abs(rem - labelStepCm) < 1e-4
}

export function shouldShowMinorGrid(gridSizeCm: number, scalePxPerCm: number): boolean {
  return gridSizeCm * Math.max(scalePxPerCm, 1e-6) >= MIN_MINOR_GRID_PX
}

/** 标尺已显示每厘米数字时，同步绘制厘米级网格 */
export function isCmPrecisionGrid(gridSizeCm: number, labelStepCm: number): boolean {
  const gs = Math.max(gridSizeCm, 0.1)
  return labelStepCm <= gs * 1.001
}

export function shouldDrawCmMinorGrid(
  gridSizeCm: number,
  scalePxPerCm: number,
  labelStepCm: number,
): boolean {
  return isCmPrecisionGrid(gridSizeCm, labelStepCm) || shouldShowMinorGrid(gridSizeCm, scalePxPerCm)
}

export interface RulerTick {
  /** 相对 ruler-h / ruler-v 容器的位置（px） */
  pos: number
  label: string
}

export function buildHorizontalRulerTicks(
  minX: number,
  maxX: number,
  offsetX: number,
  scale: number,
  gridSizeCm: number,
  viewportWidth: number,
): RulerTick[] {
  const step = computeRulerStepCm(gridSizeCm, scale)
  const ticks: RulerTick[] = []
  const startX = Math.floor(minX / step) * step
  let lastPos = -Infinity
  const minGap = minLabelSpacingPx(step, scale)

  for (let wx = startX; wx <= maxX + step * 0.001; wx += step) {
    const viewportX = offsetX + wx * scale
    const pos = viewportX - RULER_V_SIZE
    if (pos < 4 || pos > viewportWidth - RULER_V_SIZE - 4) continue
    if (pos - lastPos < minGap) continue
    lastPos = pos
    ticks.push({ pos, label: formatRulerLabel(wx) })
  }
  return ticks
}

export function buildVerticalRulerTicks(
  minY: number,
  maxY: number,
  offsetY: number,
  scale: number,
  gridSizeCm: number,
  viewportHeight: number,
): RulerTick[] {
  const step = computeRulerStepCm(gridSizeCm, scale)
  const ticks: RulerTick[] = []
  const startY = Math.floor(minY / step) * step
  let lastPos = -Infinity
  const minGap = minLabelSpacingPx(step, scale)

  for (let wy = startY; wy <= maxY + step * 0.001; wy += step) {
    const viewportY = offsetY + wy * scale
    const pos = viewportY - RULER_H_SIZE
    if (pos < 4 || pos > viewportHeight - RULER_H_SIZE - 4) continue
    if (pos - lastPos < minGap) continue
    lastPos = pos
    ticks.push({ pos, label: formatRulerLabel(wy) })
  }
  return ticks
}
