import { describe, expect, it } from 'vitest'
import {
  createCadEngine,
  createLineEntity,
  cloneEntity,
  createMoveCommand,
  docAddEntity,
  findSnap,
  patternPiecesToDocument,
  documentToPatternPieces,
  DEFAULT_LAYER_IDS,
  DEFAULT_SNAP_OPTIONS,
  mirrorEntity,
  createPatternPieceEntity,
  buildPatternRenderBundle,
  setEdgeMode,
  getEdgeModeAt,
  getHandleGuides,
  createReplaceAllPiecesCommand,
} from '../index.js'
import type { PatternPiece } from '../types.js'

const samplePiece: PatternPiece = {
  id: 'piece-1',
  name: '前片',
  vertices: [
    { x: 0, y: 0, outgoing: 'line' },
    { x: 10, y: 0, outgoing: 'line' },
    { x: 10, y: 20, outgoing: 'line' },
    { x: 0, y: 20, outgoing: 'line' },
  ],
  grainAngle: 0,
}

describe('CAD document', () => {
  it('converts pattern pieces to document and back', () => {
    const doc = patternPiecesToDocument([samplePiece])
    expect(doc.container.order.length).toBe(1)

    const restored = documentToPatternPieces(doc, [samplePiece])
    expect(restored).toHaveLength(1)
    expect(restored[0]!.id).toBe('piece-1')
    expect(restored[0]!.vertices).toHaveLength(4)
    expect(restored[0]!.vertices[1]!.x).toBe(10)
  })

  it('creates default pattern layers', () => {
    const doc = patternPiecesToDocument([samplePiece])
    expect(doc.layers.layers.length).toBeGreaterThanOrEqual(7)
    expect(doc.layers.layers.some((l) => l.id === DEFAULT_LAYER_IDS.net)).toBe(true)
    expect(doc.layers.layers.some((l) => l.id === DEFAULT_LAYER_IDS.seam)).toBe(true)
    expect(doc.layers.layers.some((l) => l.id === DEFAULT_LAYER_IDS.notch)).toBe(true)
  })
})

describe('CAD snap engine', () => {
  it('snaps to endpoint within tolerance', () => {
    let doc = patternPiecesToDocument([samplePiece])
    doc = docAddEntity(
      doc,
      createLineEntity({ x: 0, y: 0 }, { x: 30, y: 0 }, DEFAULT_LAYER_IDS.construction),
    )

    const snap = findSnap(doc, { x: 29.5, y: 0.3 }, {
      ...DEFAULT_SNAP_OPTIONS,
      tolerance: 1,
      modes: ['endpoint'],
    })

    expect(snap).not.toBeNull()
    expect(snap!.mode).toBe('endpoint')
    expect(snap!.point.x).toBeCloseTo(30)
    expect(snap!.point.y).toBeCloseTo(0)
  })

  it('snaps to midpoint', () => {
    let doc = patternPiecesToDocument([])
    doc = docAddEntity(
      doc,
      createLineEntity({ x: 0, y: 0 }, { x: 10, y: 0 }, DEFAULT_LAYER_IDS.construction),
    )

    const snap = findSnap(doc, { x: 5, y: 0.2 }, {
      ...DEFAULT_SNAP_OPTIONS,
      tolerance: 0.5,
      modes: ['midpoint'],
    })

    expect(snap).not.toBeNull()
    expect(snap!.mode).toBe('midpoint')
    expect(snap!.point.x).toBeCloseTo(5)
  })
})

describe('CAD commands', () => {
  it('move command undo/redo', () => {
    const engine = createCadEngine([samplePiece])
    const entity = engine.document.container.entities.get(engine.document.container.order[0]!)!
    const cmd = createMoveCommand([entity.id], 5, 3)
    engine.runCommand(cmd)

    const moved = engine.toPatternPieces()[0]!
    expect(moved.vertices[0]!.x).toBeCloseTo(5)
    expect(moved.vertices[0]!.y).toBeCloseTo(3)

    engine.undo()
    const restored = engine.toPatternPieces()[0]!
    expect(restored.vertices[0]!.x).toBeCloseTo(0)
    expect(restored.vertices[0]!.y).toBeCloseTo(0)

    engine.redo()
    const again = engine.toPatternPieces()[0]!
    expect(again.vertices[0]!.x).toBeCloseTo(5)
  })
})

describe('CAD transform', () => {
  it('mirrors pattern piece across vertical axis', () => {
    const entity = createPatternPieceEntity('p1', 'test', [
      { x: 2, y: 0 },
      { x: 8, y: 0 },
      { x: 8, y: 10 },
      { x: 2, y: 10 },
    ], DEFAULT_LAYER_IDS.net)

    const mirrored = mirrorEntity(entity, 5)
    expect(mirrored.type).toBe('patternPiece')
    if (mirrored.type !== 'patternPiece') return

    expect(mirrored.vertices[0]!.x).toBeCloseTo(8)
    expect(mirrored.vertices[1]!.x).toBeCloseTo(2)
  })
})

describe('CadEngine transaction', () => {
  it('merges drag edits into one undo step', () => {
    const engine = createCadEngine([samplePiece])
    engine.beginTransaction()
    const moved = engine.toPatternPieces().map((p) => ({
      ...p,
      vertices: p.vertices.map((v, i) => (i === 0 ? { ...v, x: v.x + 5, y: v.y + 3 } : v)),
    }))
    engine.loadPieces(moved)
    expect(engine.commitTransaction()).toBe(true)
    expect(engine.canUndo()).toBe(true)

    engine.undo()
    expect(engine.toPatternPieces()[0]!.vertices[0]!.x).toBeCloseTo(0)
  })
})

describe('CadEngine', () => {
  it('loads and exports pieces', () => {
    const engine = createCadEngine([samplePiece])
    expect(engine.toPatternPieces()).toHaveLength(1)

    engine.loadPieces([
      {
        ...samplePiece,
        vertices: samplePiece.vertices.map((v) => ({ ...v, x: v.x + 10 })),
      },
    ])
    expect(engine.toPatternPieces()[0]!.vertices[0]!.x).toBeCloseTo(10)
  })

  it('renders document layers', () => {
    const engine = createCadEngine([samplePiece])
    const layers = engine.render({ showGrain: true })
    expect(layers.length).toBeGreaterThan(0)
    const netLayer = layers.find((l) => l.layerId === DEFAULT_LAYER_IDS.net)
    expect(netLayer?.primitives.length).toBeGreaterThan(0)
  })
})

describe('buildPatternRenderBundle', () => {
  it('uses piece.vertices for bezier pathData (not CAD polyline)', () => {
    const curvedPiece: PatternPiece = {
      ...samplePiece,
      vertices: setEdgeMode(samplePiece.vertices, 0, 'cubic'),
    }
    const engine = createCadEngine([curvedPiece])
    const bundle = buildPatternRenderBundle(
      engine.document,
      engine.toPatternPieces(),
      { seamAllowance: 1, showSeamAllowance: false },
      () => [],
    )
    expect(bundle.pieceViews[0]!.pathData).toContain('C ')
    expect(bundle.pieceViews[0]!.pathData).not.toMatch(/^M [\d.]+ [\d.]+ L /)
  })

  it('draws the net curve during preview and omits unused render layers', () => {
    const engine = createCadEngine([samplePiece])
    const pieces = engine.toPatternPieces()
    const full = buildPatternRenderBundle(engine.document, pieces, {
      seamAllowance: 1,
      showSeamAllowance: true,
    })
    const preview = buildPatternRenderBundle(engine.document, pieces, {
      seamAllowance: 1,
      showSeamAllowance: true,
      previewNetOnly: true,
    })
    expect(full.pieceViews[0]!.seamPathData).not.toEqual(full.pieceViews[0]!.pathData)
    expect(preview.pieceViews[0]!.seamPathData).toBe(preview.pieceViews[0]!.pathData)
    expect(preview.layers).toEqual([])
  })

  it('preserves bezier metadata through runCommand undo redo', () => {
    const engine = createCadEngine([samplePiece])
    const before = engine.toPatternPieces()
    const after: PatternPiece[] = [
      {
        ...samplePiece,
        vertices: setEdgeMode(samplePiece.vertices, 0, 'cubic'),
      },
    ]
    engine.runCommand(createReplaceAllPiecesCommand(before, after))
    expect(getEdgeModeAt(engine.toPatternPieces()[0]!.vertices, 0)).toBe('cubic')
    expect(engine.toPatternPieces()[0]!.vertices[0]!.handleOut).toBeDefined()

    engine.undo()
    expect(getEdgeModeAt(engine.toPatternPieces()[0]!.vertices, 0)).toBe('line')

    engine.redo()
    expect(getEdgeModeAt(engine.toPatternPieces()[0]!.vertices, 0)).toBe('cubic')
  })

  it('preserves cubic handleIn on endpoint vertex after document round-trip', () => {
    const cubicPiece: PatternPiece = {
      ...samplePiece,
      vertices: setEdgeMode(samplePiece.vertices, 0, 'cubic'),
    }
    const doc = patternPiecesToDocument([cubicPiece])
    const restored = documentToPatternPieces(doc, [cubicPiece])[0]!
    expect(restored.vertices[0]!.handleOut).toBeDefined()
    expect(restored.vertices[1]!.handleIn).toBeDefined()
    expect(getHandleGuides(restored.vertices).filter((g) => g.kind === 'in')).toHaveLength(1)
    expect(getHandleGuides(restored.vertices).filter((g) => g.kind === 'out')).toHaveLength(1)
  })
})

describe('cloneEntity', () => {
  it('clones draft entities passed through a reactive Proxy', () => {
    const line = createLineEntity(
      { x: 0, y: 0 },
      { x: 10, y: 5 },
      DEFAULT_LAYER_IDS.construction,
    )
    const proxied = new Proxy(line, {})
    expect(() => cloneEntity(proxied as typeof line)).not.toThrow()
    const cloned = cloneEntity(proxied as typeof line)
    expect(cloned.start).toEqual({ x: 0, y: 0 })
    expect(cloned.end).toEqual({ x: 10, y: 5 })
  })
})
