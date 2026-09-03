import { describe, expect, it } from 'vitest'
import type { FabricPreset } from '../types.js'
import { applyEase, bodyToCutWidth, cutGirth, targetGirth } from './engine.js'

const knit: FabricPreset = {
  id: 'test',
  name: 'Test',
  stretchWidth: 0.75,
  stretchLength: 0.4,
  negativeEase: 0.15,
  ease: { mode: 'negative', ratio: 0.15 },
}

const woven: FabricPreset = {
  id: 'woven',
  name: 'Woven',
  stretchWidth: 1,
  stretchLength: 1,
  negativeEase: 0,
  ease: { mode: 'positive', ratio: 0, absoluteCm: 4 },
}

describe('stretch engine', () => {
  it('calculates target girth with negative ease', () => {
    expect(targetGirth(100, 0.15)).toBeCloseTo(85)
  })

  it('applies negative ease policy from fabric', () => {
    expect(applyEase(100, knit)).toBeCloseTo(85)
  })

  it('applies positive ease in cm', () => {
    expect(applyEase(100, woven)).toBeCloseTo(104)
  })

  it('calculates cut girth from stretch ratio', () => {
    expect(cutGirth(85, 0.75)).toBeCloseTo(113.33, 1)
  })

  it('calculates half cut width for hip', () => {
    const width = bodyToCutWidth(92, knit, true)
    expect(width).toBeCloseTo(52.13, 1)
  })
})
