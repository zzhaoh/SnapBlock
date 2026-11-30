import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, disposePinia, setActivePinia, type Pinia } from 'pinia'
import { nextTick } from 'vue'
import { createEmptyProject, CUSTOM_PATTERN_BLOCK_ID, flattenVertices, pathEdgePointAt, resolveEdgeAllowances, splitPatternPieceBySegment, type PatternPiece } from '@snapblock/core'
import { usePatternStore } from './pattern'
import { useProjectStore } from './project'
import { convertSelectedDraftsToPiecesAction } from '@/lib/convert-drafts'

vi.hoisted(() => {
  vi.stubGlobal('localStorage', { getItem: vi.fn(() => null), setItem: vi.fn() })
})

const original: PatternPiece = {
  id: 'curved', name: '曲线测试', grainAngle: 20, defaultSeamAllowance: 0.6,
  vertices: [
    { x: 0, y: 0, outgoing: 'cubic', handleOut: { x: 3, y: -6 }, structurePointId: 'A' },
    { x: 12, y: 0, outgoing: 'line', handleIn: { x: 9, y: -6 }, structurePointId: 'B' },
    { x: 12, y: 12, outgoing: 'line' }, { x: 0, y: 12, outgoing: 'line' },
  ],
  structurePoints: [{ id: 'A', label: 'A', x: 0, y: 0 }, { id: 'B', label: 'B', x: 12, y: 0 }],
  edgeSeamAllowances: [{ edgeIndex: 0, valueCm: 1.2 }, { edgeIndex: 2, valueCm: 2 }],
}

let pinia: Pinia
function setup(pieces: PatternPiece[] = [original]) {
  const project = createEmptyProject('保形编辑')
  project.garments[0]!.editablePieces = structuredClone(pieces)
  project.garments[0]!.isUserEdited = true
  const projects = useProjectStore()
  projects.importProject(JSON.stringify(project))
  const store = usePatternStore()
  return { store, projects }
}

describe('freeform projects', () => {
  it('retains freeform geometry through reset, measurement changes, editing and reimport', async () => {
    const project = createEmptyProject('自由版型')
    Object.assign(project.garments[0]!, { blockId: CUSTOM_PATTERN_BLOCK_ID, label: '上衣',
      params: {}, editablePieces: structuredClone([original]), isUserEdited: true,
      construction: { notes: ['抽褶需试样'], pieces: [], seams: [] } })
    const projects = useProjectStore()
    projects.importProject(JSON.stringify(project))
    const store = usePatternStore()
    expect(store.block).toBeUndefined()
    store.syncFromGenerated()
    store.setMeasurement('bust', 90)
    store.setFabricId('woven-cotton')
    await nextTick()
    expect(store.editablePieces).toEqual([original])
    store.translatePiece(original.id, 5, 0)
    store.commitDragSession()
    store.saveToActiveGarment()
    const edited = JSON.parse(JSON.stringify(store.editablePieces))
    projects.importProject(projects.exportCurrentProject())
    store.loadFromActiveGarment()
    expect(store.editablePieces).toEqual(edited)
    expect(projects.activeGarment?.blockId).toBe(CUSTOM_PATTERN_BLOCK_ID)
    expect(projects.activeGarment?.construction?.notes).toEqual(['抽褶需试样'])
  })
})

beforeEach(() => {
  pinia = createPinia()
  setActivePinia(pinia)
})
afterEach(() => disposePinia(pinia))
afterAll(() => vi.unstubAllGlobals())

describe('shape-preserving editor commands', () => {
  it('copies a piece across its selected edge and restores it on undo', () => {
    const { store } = setup()
    store.selectEdge(original.id, 1)
    expect(store.mirrorSelectedPieces()).toBe(1)
    const [source, copy] = store.editablePieces
    expect(source!.vertices).toEqual(original.vertices)
    const mirrored = flattenVertices(copy!.vertices)
    for (const point of flattenVertices(original.vertices)) {
      const reflected = { x: 24 - point.x, y: point.y }
      expect(Math.min(...mirrored.map((q) => Math.hypot(q.x - reflected.x, q.y - reflected.y)))).toBeLessThan(1e-6)
    }
    expect(copy!.name).toContain('(镜)')
    store.undo()
    expect(store.editablePieces).toEqual([original])
  })

  it('inserts a curved point with seams, persists it, and undoes/redoes exactly', async () => {
    const { store, projects } = setup()
    store.insertAndSelectVertexOnEdge(original.id, 0, { x: 6, y: -4.5 })
    const edited = JSON.parse(JSON.stringify(store.editablePieces)) as PatternPiece[]
    expect(edited[0]!.vertices).toHaveLength(5)
    expect(edited[0]!.vertices[0]!.outgoing).toBe('cubic')
    expect(edited[0]!.vertices[1]!.outgoing).toBe('cubic')
    expect(edited[0]!.edgeSeamAllowances).toEqual([
      { edgeIndex: 0, valueCm: 1.2 }, { edgeIndex: 1, valueCm: 1.2 }, { edgeIndex: 3, valueCm: 2 },
    ])
    for (let i = 0; i <= 100; i++) {
      const point = pathEdgePointAt(edited[0]!.vertices, i <= 50 ? 0 : 1, i <= 50 ? i / 50 : (i - 50) / 50)
      const expected = pathEdgePointAt(original.vertices, 0, i / 100)
      expect(point.x).toBeCloseTo(expected.x, 7)
      expect(point.y).toBeCloseTo(expected.y, 7)
    }
    store.undo()
    expect(store.editablePieces).toEqual([original])
    store.redo()
    expect(store.editablePieces).toEqual(edited)
    const saved = projects.exportCurrentProject()
    projects.importProject(saved)
    await nextTick()
    store.loadFromActiveGarment()
    expect(store.editablePieces).toEqual(edited)
  })

  it('updates the net curve during a drag and rebuilds the seam on release', () => {
    const { store } = setup()
    const before = store.piecesWithSeam[0]!
    expect(before.seamPathData).not.toEqual(before.pathData)
    const validationsBefore = store.pieceValidations
    store.selectPiece(original.id)
    store.pushHistory()
    expect(store.piecesWithSeam[0]!.seamPathData).toEqual(before.seamPathData)
    expect(store.piecesWithSeam[0]!.seamPathData).not.toEqual(store.piecesWithSeam[0]!.pathData)
    store.updateVertex(original.id, 2, 14, 12)
    const during = store.piecesWithSeam[0]!
    expect(during.pathData).not.toEqual(before.pathData)
    expect(during.seamPathData).toEqual(during.pathData)
    expect(store.pieceValidations).toBe(validationsBefore)
    store.commitDragSession()
    const after = store.piecesWithSeam[0]!
    expect(after.pathData).toEqual(during.pathData)
    expect(after.seamPathData).not.toEqual(after.pathData)
    expect(store.pieceValidations).not.toBe(validationsBefore)
  })

  it('records insert-and-drag as one undo command', () => {
    const { store } = setup()
    store.pushHistory()
    const index = store.insertVertexForDrag(original.id, 0, { x: 6, y: -4.5 })
    store.updateVertex(original.id, index, 6, -5)
    store.commitDragSession()
    const edited = JSON.parse(JSON.stringify(store.editablePieces))
    expect(store.canUndo).toBe(true)
    store.undo()
    expect(store.editablePieces).toEqual([original])
    expect(store.canUndo).toBe(false)
    store.redo()
    expect(store.editablePieces).toEqual(edited)
  })

  it('cuts the real curve, translates handles and bound points together, and restores on undo', () => {
    const { store, projects } = setup()
    const cutA = { x: 6, y: -10 }
    const cutB = { x: 6, y: 20 }
    const expected = splitPatternPieceBySegment(original, cutA, cutB)!
    expect(store.splitPiece(original.id, cutA, cutB)).toBe(true)
    const edited = JSON.parse(JSON.stringify(store.editablePieces)) as PatternPiece[]
    expect(edited).toHaveLength(2)
    expect(edited[0]!.vertices).toEqual(expected[0].vertices)
    const dx = edited[1]!.vertices[0]!.x - expected[1].vertices[0]!.x
    expect(dx).toBeGreaterThan(0)
    edited[1]!.vertices.forEach((vertex, i) => {
      const source = expected[1].vertices[i]!
      expect(vertex.x).toBeCloseTo(source.x + dx, 8)
      expect(vertex.y).toBeCloseTo(source.y, 8)
      for (const key of ['handleIn', 'handleOut'] as const) {
        if (!source[key]) continue
        expect(vertex[key]!.x).toBeCloseTo(source[key]!.x + dx, 8)
        expect(vertex[key]!.y).toBeCloseTo(source[key]!.y, 8)
      }
    })
    for (const piece of edited) {
      expect(piece.vertices.some(v => v.outgoing === 'cubic')).toBe(true)
      for (const point of piece.structurePoints ?? []) {
        const vertex = piece.vertices.find(v => v.structurePointId === point.id)!
        expect(point.x).toBeCloseTo(vertex.x, 8)
        expect(point.y).toBeCloseTo(vertex.y, 8)
      }
    }
    expect(JSON.parse(projects.exportCurrentProject()).garments[0].editablePieces).toEqual(edited)
    store.undo()
    expect(store.editablePieces).toEqual([original])
    store.redo()
    expect(store.editablePieces).toEqual(edited)
  })

  it('does not mutate history or the document for a non-crossing cut', () => {
    const { store } = setup()
    expect(store.splitPiece(original.id, { x: -5, y: -10 }, { x: -5, y: 20 })).toBe(false)
    expect(store.editablePieces).toEqual([original])
    expect(store.canUndo).toBe(false)
  })

  it('converts a circle to exact arcs with a reversible command and saved geometry', () => {
    const { store, projects } = setup()
    store.addDraftCircle({ x: 30, y: 0 }, { x: 35, y: 0 })
    store.selectedDraftEntityIds = store.draftEntities.map(entity => entity.id)
    const draftsBefore = JSON.parse(JSON.stringify(store.draftEntities))
    expect(convertSelectedDraftsToPiecesAction(store).converted).toBe(1)
    const circle = store.editablePieces[1]!
    expect(circle.vertices).toHaveLength(4)
    for (let edge = 0; edge < 4; edge++) {
      expect(circle.vertices[edge]!.outgoing).toBe('arc')
      for (let i = 0; i <= 30; i++) {
        const point = pathEdgePointAt(circle.vertices, edge, i / 30)
        expect(Math.hypot(point.x - 30, point.y)).toBeCloseTo(5, 8)
      }
    }
    const edited = JSON.parse(JSON.stringify(store.editablePieces))
    expect(store.draftEntities).toHaveLength(0)
    expect(JSON.parse(projects.exportCurrentProject()).garments[0].editablePieces).toEqual(edited)
    store.undo()
    expect(store.editablePieces).toEqual([original])
    expect(store.draftEntities).toEqual(draftsBefore)
    store.redo()
    expect(store.editablePieces).toEqual(edited)
    expect(store.draftEntities).toHaveLength(0)
  })
})

describe('vertex deletion seam mapping', () => {
  it('restores the same net and seam outline after deleting an inserted straight-edge point', async () => {
    const untouched = { ...original, id: 'untouched' }
    const { store, projects } = setup([original, untouched])
    const outlineBefore = store.piecesWithSeam[0]!.seamPathData
    store.insertAndSelectVertexOnEdge(original.id, 1, { x: 12, y: 4.6 })
    const inserted = JSON.parse(JSON.stringify(store.editablePieces)) as PatternPiece[]
    expect(inserted[0]!.edgeSeamAllowances).toEqual([
      { edgeIndex: 0, valueCm: 1.2 }, { edgeIndex: 3, valueCm: 2 },
    ])

    store.deleteSelection()

    expect(store.editablePieces).toEqual([original, untouched])
    expect(resolveEdgeAllowances(store.editablePieces[0]!, 1)).toEqual([1.2, 0.6, 2, 0.6])
    expect(store.piecesWithSeam[0]!.seamPathData).toBe(outlineBefore)
    expect(store.selectedVertexIndex).toBeNull()
    store.undo()
    expect(store.editablePieces).toEqual(inserted)
    store.redo()
    expect(store.editablePieces).toEqual([original, untouched])
    const saved = projects.exportCurrentProject()
    expect(JSON.parse(saved).garments[0].editablePieces).toEqual([original, untouched])
    projects.importProject(saved)
    await nextTick()
    store.loadFromActiveGarment()
    expect(store.editablePieces).toEqual([original, untouched])
  })

  it.each([
    { index: 0, widths: [1.1, 2.2, 3.3, 4.4] },
    { index: 1, widths: [0, 2.2, 3.3, 4.4] },
    { index: 2, widths: [0, 1.1, 3.3, 4.4] },
    { index: 3, widths: [0, 1.1, 2.2, 4.4] },
    { index: 4, widths: [0, 1.1, 2.2, 3.3] },
  ])('remaps every edge after deleting vertex $index, retaining the incoming edge allowance', ({ index, widths }) => {
    const piece: PatternPiece = {
      id: 'seamed', name: '单边缝份', defaultSeamAllowance: 0.6,
      vertices: [{ x: 0, y: 0 }, { x: 12, y: 0 }, { x: 12, y: 4 }, { x: 12, y: 12 }, { x: 0, y: 12 }]
        .map(point => ({ ...point, outgoing: 'line' })),
      edgeSeamAllowances: [0, 1.1, 2.2, 3.3, 4.4].map((valueCm, edgeIndex) => ({ edgeIndex, valueCm })),
    }
    const { store } = setup([piece])
    store.selectVertex(piece.id, index)
    store.deleteSelection()
    expect(store.editablePieces[0]!.vertices).toEqual(piece.vertices.filter((_, i) => i !== index))
    expect(store.editablePieces[0]!.edgeSeamAllowances).toEqual(widths.map((valueCm, edgeIndex) => ({ edgeIndex, valueCm })))
    expect(resolveEdgeAllowances(store.editablePieces[0]!, 1)).toEqual(widths)
    store.undo()
    expect(store.editablePieces).toEqual([piece])
  })

  it.each([undefined, 0.6])('keeps inherited allowances instead of copying the removed outgoing override (default %s)', (defaultSeamAllowance) => {
    const piece: PatternPiece = {
      ...original, defaultSeamAllowance,
      edgeSeamAllowances: [{ edgeIndex: 2, valueCm: 2 }, { edgeIndex: 3, valueCm: 0 }],
    }
    const { store } = setup([piece])
    store.selectVertex(piece.id, 2)
    store.deleteSelection()
    expect(store.editablePieces[0]!.edgeSeamAllowances).toEqual([{ edgeIndex: 2, valueCm: 0 }])
    expect(resolveEdgeAllowances(store.editablePieces[0]!, 1)).toEqual([
      defaultSeamAllowance ?? 1, defaultSeamAllowance ?? 1, 0,
    ])
  })

  it.each([{ edgeSeamAllowances: undefined }, { edgeSeamAllowances: [] }])('does not create per-edge overrides when deleting a vertex without them ($edgeSeamAllowances)', ({ edgeSeamAllowances }) => {
    const piece: PatternPiece = { ...original, edgeSeamAllowances }
    const { store } = setup([piece])
    store.selectVertex(piece.id, 2)
    store.deleteSelection()
    expect(store.editablePieces[0]!.edgeSeamAllowances).toEqual(edgeSeamAllowances)
    expect(resolveEdgeAllowances(store.editablePieces[0]!, 1)).toEqual([0.6, 0.6, 0.6])
    const triangle = JSON.parse(JSON.stringify(store.editablePieces))
    store.selectVertex(piece.id, 1)
    store.deleteSelection()
    expect(store.editablePieces).toEqual(triangle)
    store.undo()
    expect(store.editablePieces).toEqual([piece])
    expect(store.canUndo).toBe(false)
  })
})
