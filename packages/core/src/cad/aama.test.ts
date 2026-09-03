import { describe, expect, it } from 'vitest'
import {
  AAMA_LAYER,
  aamaLayerToInternal,
  createDefaultPatternLayers,
  DEFAULT_LAYER_IDS,
  internalLayerToAama,
} from '../index.js'

describe('AAMA layer mapping', () => {
  it('maps internal layer ids to AAMA numbers', () => {
    expect(internalLayerToAama(DEFAULT_LAYER_IDS.seam)).toBe(AAMA_LAYER.boundary)
    expect(internalLayerToAama(DEFAULT_LAYER_IDS.net)).toBe(AAMA_LAYER.sewLine)
    expect(internalLayerToAama(DEFAULT_LAYER_IDS.notch)).toBe(AAMA_LAYER.notches)
    expect(internalLayerToAama(DEFAULT_LAYER_IDS.grain)).toBe(AAMA_LAYER.grainLine)
    expect(internalLayerToAama(DEFAULT_LAYER_IDS.drill)).toBe(AAMA_LAYER.drillHoles)
    expect(internalLayerToAama(DEFAULT_LAYER_IDS.mirror)).toBe(AAMA_LAYER.mirrorLine)
  })

  it('maps AAMA numbers back to internal layer ids', () => {
    expect(aamaLayerToInternal(AAMA_LAYER.boundary)).toBe(DEFAULT_LAYER_IDS.seam)
    expect(aamaLayerToInternal(AAMA_LAYER.sewLine)).toBe(DEFAULT_LAYER_IDS.net)
    expect(aamaLayerToInternal(AAMA_LAYER.notches)).toBe(DEFAULT_LAYER_IDS.notch)
  })

  it('creates default layers with aamaNumber metadata', () => {
    const layers = createDefaultPatternLayers()
    expect(layers.length).toBe(8)
    const seam = layers.find((l) => l.id === DEFAULT_LAYER_IDS.seam)
    const notch = layers.find((l) => l.id === DEFAULT_LAYER_IDS.notch)
    const mirror = layers.find((l) => l.id === DEFAULT_LAYER_IDS.mirror)
    expect(seam?.aamaNumber).toBe(1)
    expect(notch?.aamaNumber).toBe(4)
    expect(mirror?.aamaNumber).toBe(6)
  })
})
