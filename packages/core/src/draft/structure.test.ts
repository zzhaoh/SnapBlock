import { describe, expect, it } from 'vitest'
import {
  bindVertexToStructurePoint,
  mirrorStructurePoints,
  promoteVertexToStructurePoint,
  structurePoint,
  syncStructurePointsFromVertices,
  syncVerticesFromStructurePoints,
  vertexAt,
} from './structure.js'

describe('structure points', () => {
  it('syncs vertex positions from structure points', () => {
    const points = [structurePoint('a', 'A', 10, 20)]
    const vertices = [vertexAt({ x: 0, y: 0 }, 'a')]
    const next = syncVerticesFromStructurePoints(vertices, points)
    expect(next[0]!.x).toBe(10)
    expect(next[0]!.y).toBe(20)
    expect(next[0]!.structurePointId).toBe('a')
  })

  it('skips locked structure points when syncing vertices', () => {
    const points = [structurePoint('a', 'A', 10, 20, { locked: true })]
    const vertices = [vertexAt({ x: 1, y: 2 }, 'a')]
    const next = syncVerticesFromStructurePoints(vertices, points, { skipLocked: true })
    expect(next[0]!.x).toBe(1)
    expect(next[0]!.y).toBe(2)
  })

  it('writes vertex edits back to unlocked structure points', () => {
    const points = [
      structurePoint('a', 'A', 0, 0),
      structurePoint('b', 'B', 5, 5, { locked: true }),
    ]
    const vertices = [
      vertexAt({ x: 3, y: 4 }, 'a'),
      vertexAt({ x: 9, y: 9 }, 'b'),
    ]
    const next = syncStructurePointsFromVertices(points, vertices)
    expect(next[0]).toMatchObject({ x: 3, y: 4 })
    expect(next[1]).toMatchObject({ x: 5, y: 5 })
  })

  it('mirrors structure points across an axis', () => {
    const points = [structurePoint('left', '左', -10, 2)]
    const mirrored = mirrorStructurePoints(points, 0)
    expect(mirrored[0]!.id).toBe('left-m')
    expect(mirrored[0]!.x).toBeCloseTo(10)
  })

  it('binds a vertex to a structure point id', () => {
    const vertices = [vertexAt({ x: 1, y: 1 })]
    const next = bindVertexToStructurePoint(vertices, 0, 'sp1')
    expect(next[0]!.structurePointId).toBe('sp1')
  })

  it('promotes a vertex to a structure point', () => {
    const piece = {
      id: 'p1',
      name: 'Custom',
      vertices: [vertexAt({ x: 3, y: 4 }), vertexAt({ x: 10, y: 0 })],
    }
    const next = promoteVertexToStructurePoint(piece, 0, '角点 A')
    expect(next.structurePoints).toHaveLength(1)
    expect(next.structurePoints![0]).toMatchObject({ label: '角点 A', x: 3, y: 4 })
    expect(next.vertices[0]!.structurePointId).toBe(next.structurePoints![0]!.id)
  })
})
