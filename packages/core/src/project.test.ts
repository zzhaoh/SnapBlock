import { describe, expect, it } from 'vitest'
import { createGarment, createSwimCollectionProject, normalizeGarment, normalizeProject, parseProject, serializeProject } from './project.js'
import { CUSTOM_PATTERN_BLOCK_ID } from './types.js'

describe('normalizeGarment', () => {
  it('preserves freeform pieces and construction notes under collection labels on round trip', () => {
    const project = createSwimCollectionProject('自由裁片')
    for (const garment of project.garments) {
      garment.blockId = CUSTOM_PATTERN_BLOCK_ID
      garment.params = {}
      garment.isUserEdited = true
      garment.editablePieces = [{ id: 'custom', name: '自由裁片', vertices: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 5, y: 20 }] }]
      garment.construction = { notes: ['保留说明'], pieces: [{ id: 'custom', cutCount: 2, material: '里布', notes: [] }], seams: [] }
    }
    expect(parseProject(serializeProject(project))).toEqual(project)
  })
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
