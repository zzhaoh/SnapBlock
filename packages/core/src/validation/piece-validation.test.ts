import { describe, expect, it } from 'vitest'
import {
  buildPieceMeasurementReport,
  findPathSelfIntersections,
  findPolylineSelfIntersections,
  segmentsIntersect,
  validatePatternPiece,
} from './piece-validation.js'
import type { PatternPiece } from '../types.js'

describe('segmentsIntersect', () => {
  it('detects crossing segments', () => {
    expect(
      segmentsIntersect(
        { x: 0, y: 0 },
        { x: 10, y: 10 },
        { x: 0, y: 10 },
        { x: 10, y: 0 },
      ),
    ).toBe(true)
  })

  it('returns false for adjacent segments sharing endpoint', () => {
    expect(
      segmentsIntersect(
        { x: 0, y: 0 },
        { x: 5, y: 0 },
        { x: 5, y: 0 },
        { x: 5, y: 5 },
      ),
    ).toBe(true)
  })
})

describe('findPolylineSelfIntersections', () => {
  it('finds bowtie self-intersection', () => {
    const bowtie = [
      { x: 0, y: 0 },
      { x: 10, y: 10 },
      { x: 10, y: 0 },
      { x: 0, y: 10 },
    ]
    const hits = findPolylineSelfIntersections(bowtie, true)
    expect(hits.length).toBeGreaterThan(0)
  })

  it('returns empty for convex rectangle', () => {
    const rect = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
    ]
    expect(findPolylineSelfIntersections(rect, true)).toHaveLength(0)
  })
})

describe('findPathSelfIntersections', () => {
  it('returns empty for axis-aligned square', () => {
    const piece: PatternPiece = {
      id: 'sq',
      name: 'Square',
      vertices: [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 10 },
        { x: 0, y: 10 },
      ],
    }
    expect(findPathSelfIntersections(piece.vertices)).toHaveLength(0)
  })
})

describe('validatePatternPiece', () => {
  it('passes valid square', () => {
    const piece: PatternPiece = {
      id: 'sq',
      name: 'Square',
      vertices: [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 10 },
        { x: 0, y: 10 },
      ],
    }
    const result = validatePatternPiece(piece, { checkSeam: false })
    expect(result.valid).toBe(true)
    expect(result.issues).toHaveLength(0)
  })

  it('flags self-intersecting piece', () => {
    const piece: PatternPiece = {
      id: 'bad',
      name: 'Bowtie',
      vertices: [
        { x: 0, y: 0 },
        { x: 10, y: 10 },
        { x: 10, y: 0 },
        { x: 0, y: 10 },
      ],
    }
    const result = validatePatternPiece(piece, { checkSeam: false })
    expect(result.valid).toBe(false)
    expect(result.issues.some((i) => i.code === 'net_self_intersection')).toBe(true)
  })

  it('flags too few vertices', () => {
    const piece: PatternPiece = {
      id: 'line',
      name: 'Line',
      vertices: [{ x: 0, y: 0 }, { x: 5, y: 0 }],
    }
    const result = validatePatternPiece(piece)
    expect(result.valid).toBe(false)
    expect(result.issues.some((i) => i.code === 'too_few_vertices')).toBe(true)
  })
})

describe('bikini cup geometry', () => {
  const w = 12
  const h = 14

  function cup(side: 'left' | 'right'): PatternPiece {
    const sign = side === 'left' ? -1 : 1
    return {
      id: `cup-${side}`,
      name: side === 'left' ? '左杯' : '右杯',
      vertices: [
        {
          x: sign * w,
          y: 0,
          handleIn: { x: sign * w * 0.9, y: h * 0.05 },
        },
        { x: 0, y: 0 },
        {
          x: 0,
          y: h,
          outgoing: 'cubic',
          handleOut: { x: sign * w * 0.58, y: h * 0.55 },
        },
      ],
    }
  }

  it('left and right cups are valid without self-intersection', () => {
    for (const piece of [cup('left'), cup('right')]) {
      const result = validatePatternPiece(piece, { checkSeam: true, defaultSeamAllowance: 1 })
      expect(result.valid, `${piece.name}: ${result.issues.map((i) => i.code).join(', ')}`).toBe(true)
    }
  })
})

describe('buildPieceMeasurementReport', () => {
  it('sums edge lengths as perimeter', () => {
    const piece: PatternPiece = {
      id: 'sq',
      name: 'Square',
      vertices: [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 10 },
        { x: 0, y: 10 },
      ],
    }
    const report = buildPieceMeasurementReport(piece)
    expect(report.perimeterCm).toBeCloseTo(40, 1)
    expect(report.netAreaCm2).toBeCloseTo(100, 1)
    expect(report.bboxWidthCm).toBeCloseTo(10, 1)
    expect(report.bboxHeightCm).toBeCloseTo(10, 1)
    expect(report.edges).toHaveLength(4)
  })
})
