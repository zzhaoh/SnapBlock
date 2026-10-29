/**
 * 本阶段功能冒烟测试：手动画线、编辑、合并、转裁片、undo、持久化
 */
import { describe, expect, it } from 'vitest'
import {
  convertDraftEntitiesToPieces,
  createCadEngine,
  createCircleEntity,
  createLineEntity,
  createPolylineEntity,
  createReplaceAllPiecesCommand,
  DEFAULT_LAYER_IDS,
  draftEntityToPath,
  insertDraftPathVertex,
  moveDraftPathVertex,
  setDraftPathEdgeMode,
  tryJoinDraftEntitiesToClosedPath,
  findSnap,
  DEFAULT_SNAP_OPTIONS,
} from '../index.js'
import type { GarmentItem } from '../types.js'
import { serializeProject, parseProject, createGarment } from '../project.js'

describe('draft smoke: draw & move', () => {
  it('adds line/rect/circle draft entities', () => {
    const engine = createCadEngine([])
    engine.addEntities([
      createLineEntity({ x: 0, y: 0 }, { x: 10, y: 0 }, DEFAULT_LAYER_IDS.construction),
      createPolylineEntity(
        [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 5 }, { x: 0, y: 5 }],
        true,
        DEFAULT_LAYER_IDS.construction,
      ),
      createCircleEntity({ x: 20, y: 20 }, 3, DEFAULT_LAYER_IDS.construction),
    ])
    expect(engine.getDraftEntities()).toHaveLength(3)
  })

  it('moves draft entities with undo', () => {
    const line = createLineEntity({ x: 0, y: 0 }, { x: 10, y: 0 }, DEFAULT_LAYER_IDS.construction)
    const engine = createCadEngine([])
    engine.addEntities([line])
    const id = engine.getDraftEntities()[0]!.id
    engine.moveEntities([id], 5, 3)
    const moved = engine.getDraftEntities()[0]!
    expect(moved.type).toBe('line')
    if (moved.type === 'line') {
      expect(moved.start.x).toBeCloseTo(5)
      expect(moved.end.y).toBeCloseTo(3)
    }
    expect(engine.canUndo()).toBe(true)
    engine.undo()
    const restored = engine.getDraftEntities()[0]!
    if (restored.type === 'line') {
      expect(restored.start.x).toBeCloseTo(0)
    }
  })
})

describe('draft smoke: path editing', () => {
  it('inserts vertex on line and converts to polyline', () => {
    const line = createLineEntity({ x: 0, y: 0 }, { x: 10, y: 0 }, DEFAULT_LAYER_IDS.construction)
    const updated = insertDraftPathVertex(line, 0, { x: 5, y: 0 })
    expect(updated?.type).toBe('polyline')
    if (updated?.type === 'polyline') expect(updated.vertices).toHaveLength(3)
  })

  it('moves draft vertex', () => {
    const line = createLineEntity({ x: 0, y: 0 }, { x: 10, y: 0 }, DEFAULT_LAYER_IDS.construction)
    const moved = moveDraftPathVertex(line, 1, 10, 2)
    expect(moved?.type).toBe('line')
    if (moved?.type === 'line') {
      expect(moved.end.x).toBeCloseTo(10)
      expect(moved.end.y).toBeCloseTo(2)
    }
  })

  it('applies cubic curve to draft edge', () => {
    const line = createLineEntity({ x: 0, y: 0 }, { x: 10, y: 0 }, DEFAULT_LAYER_IDS.construction)
    const curved = setDraftPathEdgeMode(line, 0, 'cubic')
    const path = draftEntityToPath(curved!)
    expect(path?.vertices[0]?.handleOut).toBeDefined()
  })
})

describe('draft smoke: endpoint snap', () => {
  it('snaps to another line endpoint when dragging', () => {
    const a = createLineEntity({ x: 0, y: 0 }, { x: 10, y: 0 }, DEFAULT_LAYER_IDS.construction)
    const b = createLineEntity({ x: 10, y: 0 }, { x: 10, y: 8 }, DEFAULT_LAYER_IDS.construction)
    const engine = createCadEngine([])
    engine.addEntities([a, b])
    const doc = engine.document
    const snap = findSnap(
      doc,
      { x: 10.1, y: 0.15 },
      {
        ...DEFAULT_SNAP_OPTIONS,
        modes: ['endpoint'],
        excludeEntityIds: [a.id],
        endpointTolerance: 1.2,
      },
    )
    expect(snap).not.toBeNull()
    expect(snap!.point.x).toBeCloseTo(10)
    expect(snap!.point.y).toBeCloseTo(0)
  })
})

describe('draft smoke: join & convert to piece', () => {
  const rectLines = () => [
    createLineEntity({ x: 0, y: 0 }, { x: 10, y: 0 }, DEFAULT_LAYER_IDS.construction),
    createLineEntity({ x: 10, y: 0 }, { x: 10, y: 8 }, DEFAULT_LAYER_IDS.construction),
    createLineEntity({ x: 10, y: 8 }, { x: 0, y: 8 }, DEFAULT_LAYER_IDS.construction),
    createLineEntity({ x: 0, y: 8 }, { x: 0, y: 0 }, DEFAULT_LAYER_IDS.construction),
  ]

  it('joins 4 lines into closed path', () => {
    const joined = tryJoinDraftEntitiesToClosedPath(rectLines())
    expect('vertices' in joined).toBe(true)
    if ('vertices' in joined) expect(joined.vertices.length).toBe(4)
  })

  it('converts joined lines to one pattern piece', () => {
    const batch = convertDraftEntitiesToPieces(rectLines())
    expect(batch.pieces).toHaveLength(1)
    expect(batch.pieces[0]!.vertices.length).toBeGreaterThanOrEqual(4)
    expect(batch.convertedEntityIds).toHaveLength(4)
  })

  it('converts rect polyline directly', () => {
    const rect = createPolylineEntity(
      [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 5 }, { x: 0, y: 5 }],
      true,
      DEFAULT_LAYER_IDS.construction,
    )
    const batch = convertDraftEntitiesToPieces([rect])
    expect(batch.pieces).toHaveLength(1)
  })

  it('converts circle to piece', () => {
    const circle = createCircleEntity({ x: 5, y: 5 }, 3, DEFAULT_LAYER_IDS.construction)
    const batch = convertDraftEntitiesToPieces([circle])
    expect(batch.pieces).toHaveLength(1)
    expect(batch.pieces[0]!.vertices).toHaveLength(4)
    for (const vertex of batch.pieces[0]!.vertices) {
      expect(vertex.outgoing).toBe('arc')
      expect(vertex.arcBulge).toBeCloseTo(Math.tan(Math.PI / 8), 12)
      expect(Math.hypot(vertex.x - 5, vertex.y - 5)).toBeCloseTo(3, 12)
    }
  })

  it('convert + remove drafts via replace command preserves pieces on undo', () => {
    const lines = rectLines()
    const engine = createCadEngine([{ id: 'p0', name: '原片', vertices: [
      { x: 0, y: 0, outgoing: 'line' },
      { x: 5, y: 0, outgoing: 'line' },
      { x: 5, y: 5, outgoing: 'line' },
      { x: 0, y: 5, outgoing: 'line' },
    ] }])
    const beforePieces = engine.toPatternPieces()
    engine.addEntities(lines)
    const withDrafts = engine.getDraftEntities()
    const batch = convertDraftEntitiesToPieces(withDrafts)
    const afterPieces = [...beforePieces, ...batch.pieces]
    const afterDrafts = withDrafts.filter((e) => !batch.convertedEntityIds.includes(e.id))
    engine.runCommand(
      createReplaceAllPiecesCommand(beforePieces, afterPieces, withDrafts, afterDrafts),
    )
    expect(engine.toPatternPieces().length).toBe(2)
    expect(engine.getDraftEntities()).toHaveLength(0)
    engine.undo()
    expect(engine.getDraftEntities()).toHaveLength(4)
    expect(engine.toPatternPieces().length).toBe(1)
  })
})

describe('draft smoke: persistence', () => {
  it('round-trips draftEntities in project JSON', () => {
    const garment: GarmentItem = {
      ...createGarment('测试', 'swim-bikini-bottom'),
      editablePieces: null,
      draftEntities: [
        createLineEntity({ x: 1, y: 2 }, { x: 8, y: 2 }, DEFAULT_LAYER_IDS.construction),
        createCircleEntity({ x: 5, y: 5 }, 2, DEFAULT_LAYER_IDS.construction),
      ],
      isUserEdited: true,
    }
    const fullProject = {
      id: 'proj-smoke',
      name: '冒烟',
      measurements: {
        bust: 88,
        waist: 70,
        hip: 94,
        height: 165,
        backLength: 38,
        frontLength: 42,
        shoulderWidth: 38,
        armLength: 55,
      },
      garments: [garment],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }
    const json = serializeProject(fullProject as never)
    const parsed = parseProject(json)
    expect(parsed.garments[0]?.draftEntities).toHaveLength(2)
    expect(parsed.garments[0]?.draftEntities?.[0]?.type).toBe('line')
  })
})
