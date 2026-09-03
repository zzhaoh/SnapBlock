import { describe, expect, it } from 'vitest'
import { createGarment, createSwimCollectionProject, normalizeGarment, normalizeProject } from './project.js'

describe('normalizeGarment', () => {
  it('fixes mismatched swim collection block ids by label', () => {
    const wrong = createGarment('上衣', 'swim-skirt')
    const fixed = normalizeGarment(wrong)
    expect(fixed.blockId).toBe('swim-bikini-top')
    expect(fixed.editablePieces).toBeNull()
    expect(fixed.isUserEdited).toBe(false)
  })

  it('leaves correct garments unchanged', () => {
    const garment = createGarment('裙子', 'swim-skirt')
    expect(normalizeGarment(garment)).toBe(garment)
  })

  it('normalizes swim collection project', () => {
    const project = createSwimCollectionProject('test')
    project.garments[0] = createGarment('上衣', 'swim-skirt')
    const normalized = normalizeProject(project)
    expect(normalized.garments[0]!.blockId).toBe('swim-bikini-top')
  })
})
