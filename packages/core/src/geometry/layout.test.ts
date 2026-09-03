import { describe, expect, it } from 'vitest'
import { autoLayoutPieces, piecesToWorldSpace } from './layout.js'

describe('piecesToWorldSpace', () => {
  it('bakes layout offset into vertex coordinates', () => {
    const pieces = [
      {
        id: 'a',
        name: 'A',
        vertices: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }],
      },
    ]
    const layouts = [{ pieceId: 'a', offsetX: 50, offsetY: 30 }]
    const world = piecesToWorldSpace(pieces, layouts)
    expect(world[0]!.vertices[0]).toEqual({ x: 50, y: 30 })
    expect(world[0]!.vertices[1]).toEqual({ x: 60, y: 30 })
  })

  it('bakes layout offset into structure point coordinates', () => {
    const pieces = [
      {
        id: 'a',
        name: 'A',
        vertices: [
          { x: 0, y: 0, structurePointId: 'waist' },
          { x: 10, y: 0 },
          { x: 10, y: 10 },
        ],
        structurePoints: [{ id: 'waist', label: '腰', x: 0, y: 0 }],
      },
    ]
    const layouts = [{ pieceId: 'a', offsetX: 50, offsetY: 30 }]
    const world = piecesToWorldSpace(pieces, layouts)
    expect(world[0]!.structurePoints![0]).toMatchObject({ x: 50, y: 30 })
  })
})

describe('autoLayoutPieces', () => {
  it('lays pieces left to right without overlap', () => {
    const pieces = [
      {
        id: 'a',
        name: 'A',
        vertices: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }],
      },
      {
        id: 'b',
        name: 'B',
        vertices: [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 5 }],
      },
    ]
    const layouts = autoLayoutPieces(pieces, 20)
    expect(layouts[0]!.offsetX).toBe(0)
    expect(layouts[1]!.offsetX).toBeGreaterThan(10)
  })
})
