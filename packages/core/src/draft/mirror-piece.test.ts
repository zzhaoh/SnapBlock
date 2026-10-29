import { describe, expect, it } from 'vitest'
import { flattenVertices } from '../geometry/path.js'
import { boundingBox } from '../geometry/point.js'
import { structurePoint, vertexAt } from './structure.js'
import { mirrorPatternPiece, mirrorPatternPieceAcrossLine, separateMirroredPieceIfOverlapping } from './mirror-piece.js'

describe('mirrorPatternPiece', () => {
  it('mirrors a rectangle across vertical axis', () => {
    const piece = {
      id: 'rect',
      name: 'Rect',
      vertices: [
        vertexAt({ x: 0, y: 0 }),
        vertexAt({ x: 10, y: 0 }),
        vertexAt({ x: 10, y: 5 }),
        vertexAt({ x: 0, y: 5 }),
      ],
    }
    const mirrored = mirrorPatternPiece(piece, 5, { newId: 'rect-m', newName: 'Rect M' })
    const flat = flattenVertices(mirrored.vertices)
    const bb = boundingBox(flat)
    expect(bb.width).toBeCloseTo(10)
    expect(bb.height).toBeCloseTo(5)
    expect(mirrored.name).toBe('Rect M')
  })

  it('mirrors structure points and remaps vertex bindings', () => {
    const piece = {
      id: 'p1',
      name: 'Half',
      structurePoints: [
        structurePoint('left', '左', -5, 0),
        structurePoint('right', '右', 5, 0),
      ],
      vertices: [
        vertexAt({ x: -5, y: 0 }, 'left'),
        vertexAt({ x: 5, y: 0 }, 'right'),
        vertexAt({ x: 0, y: 10 }),
      ],
    }
    const mirrored = mirrorPatternPiece(piece, 0, { newId: 'p1-m' })
    expect(mirrored.structurePoints?.find((sp) => sp.id === 'left-m')?.x).toBeCloseTo(5)
    expect(mirrored.structurePoints?.find((sp) => sp.id === 'right-m')?.x).toBeCloseTo(-5)
    expect(mirrored.vertices.some((v) => v.structurePointId === 'left-m')).toBe(true)
  })

  it('flips grain angle', () => {
    const piece = {
      id: 'g',
      name: 'G',
      grainAngle: 30,
      vertices: [vertexAt({ x: 0, y: 0 }), vertexAt({ x: 1, y: 0 }), vertexAt({ x: 0, y: 1 })],
    }
    const mirrored = mirrorPatternPiece(piece, 0, { newId: 'g-m' })
    expect(mirrored.grainAngle).toBeCloseTo(-30)
  })

  it('mirrors across a vertical mirror line segment', () => {
    const piece = {
      id: 'p',
      name: 'P',
      vertices: [
        vertexAt({ x: 0, y: 0 }),
        vertexAt({ x: 4, y: 0 }),
        vertexAt({ x: 4, y: 8 }),
      ],
    }
    const mirrored = mirrorPatternPieceAcrossLine(
      piece,
      { x: 5, y: -2 },
      { x: 5, y: 12 },
      { newId: 'p-m' },
    )
    const xs = mirrored.vertices.map((v) => v.x)
    expect(Math.min(...xs)).toBeGreaterThan(5)
    expect(Math.max(...xs)).toBeLessThanOrEqual(10)
  })

  it('keeps mirrored piece on the opposite side of a vertical axis', () => {
    const piece = {
      id: 'cup',
      name: 'Cup',
      vertices: [
        vertexAt({ x: 20, y: 10 }),
        vertexAt({ x: 60, y: 10 }),
        vertexAt({ x: 50, y: 40 }),
        vertexAt({ x: 30, y: 40 }),
      ],
    }
    const axisX = 100
    let mirrored = mirrorPatternPieceAcrossLine(
      piece,
      { x: axisX, y: 0 },
      { x: axisX, y: 100 },
      { newId: 'cup-m' },
    )
    mirrored = separateMirroredPieceIfOverlapping(piece, mirrored)
    const origMaxX = Math.max(...piece.vertices.map((v) => v.x))
    const mirMinX = Math.min(...mirrored.vertices.map((v) => v.x))
    expect(origMaxX).toBeLessThan(axisX)
    expect(mirMinX).toBeGreaterThan(axisX)
  })
})


describe('mixed-edge mirror regression', () => {
  it('preserves the reflected sampled outline and edge allowances', () => {
    const piece = {id:'curve',name:'curve',edgeSeamAllowances:[{edgeIndex:0,valueCm:1.5}],vertices:[
      {x:0,y:0,outgoing:'cubic' as const,handleOut:{x:2,y:-3}},
      {x:10,y:0,handleIn:{x:8,y:-3}}, {x:10,y:10},{x:0,y:10},
    ]}
    const reflected = mirrorPatternPiece(piece, 0)
    const original = flattenVertices(piece.vertices)
    const mirrored = flattenVertices(reflected.vertices)
    for (const point of original) {
      expect(Math.min(...mirrored.map(p => Math.hypot(p.x + point.x,p.y-point.y)))).toBeLessThan(1e-7)
    }
    expect(reflected.edgeSeamAllowances).toEqual([{edgeIndex:2,valueCm:1.5}])
  })
})
