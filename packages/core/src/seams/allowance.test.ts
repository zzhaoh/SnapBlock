import { describe, expect, it } from 'vitest'
import {
  getEdgeSeamAllowance,
  resolveEdgeAllowances,
  setEdgeSeamAllowance,
} from './allowance.js'
import type { PatternPiece } from '../types.js'

function squarePiece(id = 'p1'): PatternPiece {
  return {
    id,
    name: 'Square',
    vertices: [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
    ],
  }
}

describe('resolveEdgeAllowances', () => {
  it('fills all edges with default when no overrides', () => {
    const values = resolveEdgeAllowances(squarePiece(), 1)
    expect(values).toEqual([1, 1, 1, 1])
  })

  it('applies per-edge overrides', () => {
    const piece: PatternPiece = {
      ...squarePiece(),
      edgeSeamAllowances: [
        { edgeIndex: 1, valueCm: 2 },
        { edgeIndex: 3, valueCm: 0.5 },
      ],
    }
    expect(resolveEdgeAllowances(piece, 1)).toEqual([1, 2, 1, 0.5])
  })

  it('uses piece default for non-overridden edges', () => {
    const piece: PatternPiece = {
      ...squarePiece(),
      defaultSeamAllowance: 1.5,
      edgeSeamAllowances: [{ edgeIndex: 0, valueCm: 2 }],
    }
    expect(resolveEdgeAllowances(piece, 1)).toEqual([2, 1.5, 1.5, 1.5])
  })
})

describe('setEdgeSeamAllowance', () => {
  it('adds override when different from default', () => {
    const next = setEdgeSeamAllowance(squarePiece(), 2, 1.5, 1)
    expect(next.edgeSeamAllowances).toEqual([{ edgeIndex: 2, valueCm: 1.5 }])
  })

  it('removes override when equal to default', () => {
    const piece: PatternPiece = {
      ...squarePiece(),
      edgeSeamAllowances: [{ edgeIndex: 2, valueCm: 1.5 }],
    }
    const next = setEdgeSeamAllowance(piece, 2, 1, 1)
    expect(next.edgeSeamAllowances).toBeUndefined()
  })
})

describe('getEdgeSeamAllowance', () => {
  it('returns resolved value for edge', () => {
    const piece: PatternPiece = {
      ...squarePiece(),
      edgeSeamAllowances: [{ edgeIndex: 1, valueCm: 2.5 }],
    }
    expect(getEdgeSeamAllowance(piece, 1, 1)).toBe(2.5)
    expect(getEdgeSeamAllowance(piece, 0, 1)).toBe(1)
  })
})
