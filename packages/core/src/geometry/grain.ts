import type { Point2D } from '../types.js'

const DEFAULT_GRAIN_HALF_LEN = 15

/** 将布纹角归一化到 [0, 360) */
export function normalizeGrainAngleDeg(angleDeg: number): number {
  return ((angleDeg % 360) + 360) % 360
}

/** 由裁片中心与布纹角计算布纹线端点（角度 0° = 向右，顺时针为正，Y 轴向下） */
export function grainLineEndpoints(
  center: Point2D,
  angleDeg = 0,
  halfLen = DEFAULT_GRAIN_HALF_LEN,
): { start: Point2D; end: Point2D } {
  const rad = (normalizeGrainAngleDeg(angleDeg) * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  return {
    start: { x: center.x - halfLen * cos, y: center.y - halfLen * sin },
    end: { x: center.x + halfLen * cos, y: center.y + halfLen * sin },
  }
}

/** 由中心到目标点计算布纹角（度） */
export function grainAngleFromPoint(center: Point2D, target: Point2D): number {
  return normalizeGrainAngleDeg((Math.atan2(target.y - center.y, target.x - center.x) * 180) / Math.PI)
}
