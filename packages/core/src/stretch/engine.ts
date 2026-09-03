import type { FabricPreset } from '../types.js'
import { resolveEasePolicy } from '../types.js'

/**
 * 目标成衣围度 = 人体围度按松量策略调整
 * @deprecated 优先使用 applyEase(body, fabric)
 */
export function targetGirth(bodyGirth: number, negativeEase: number): number {
  return bodyGirth * (1 - negativeEase)
}

/** 按面料松量策略得到目标成衣围度 */
export function applyEase(bodyGirth: number, fabric: FabricPreset): number {
  const ease = resolveEasePolicy(fabric)
  if (ease.mode === 'none') return bodyGirth
  if (ease.mode === 'positive') {
    const add = ease.absoluteCm ?? bodyGirth * ease.ratio
    return bodyGirth + add
  }
  return bodyGirth * (1 - ease.ratio)
}

/**
 * 裁片围度 = 目标围度 / 拉伸率
 * stretchRatio 0.75 表示面料可拉伸，裁片需缩小
 */
export function cutGirth(target: number, stretchRatio: number): number {
  if (stretchRatio <= 0) throw new Error('stretchRatio must be positive')
  return target / stretchRatio
}

/**
 * 一步计算：人体围度 → 裁片宽度（半围时除以 2）
 */
export function bodyToCutWidth(
  bodyGirth: number,
  fabric: FabricPreset,
  half = true,
): number {
  const target = applyEase(bodyGirth, fabric)
  const cut = cutGirth(target, fabric.stretchWidth)
  return half ? cut / 2 : cut
}

/**
 * 纵向：裤长等需考虑纵向拉伸
 */
export function bodyToCutLength(bodyLength: number, fabric: FabricPreset): number {
  return cutGirth(bodyLength, fabric.stretchLength)
}
