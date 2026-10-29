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

/** Explicit wearing extension, not the fabric's maximum stretch capacity. */
export function cutGirth(target: number, wearingExtension: number): number {
  if (!Number.isFinite(wearingExtension) || wearingExtension < 0) throw new Error('wearingExtension must be non-negative')
  return target / (1 + wearingExtension)
}

/** Ease already defines relaxed girth; do not apply maximum stretch a second time. */
export function bodyToCutWidth(bodyGirth: number, fabric: FabricPreset, half = true): number {
  const cut = applyEase(bodyGirth, fabric)
  return half ? cut / 2 : cut
}

/** Preserve length until a separate longitudinal wearing-ease policy is provided. */
export function bodyToCutLength(bodyLength: number, _fabric: FabricPreset): number {
  return bodyLength
}
