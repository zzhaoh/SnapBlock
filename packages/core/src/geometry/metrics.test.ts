import { describe, expect, it } from 'vitest'
import {
  edgeLength,
  formatEdgeMetricLabel,
  getEdgeMetrics,
  getPiecePrecisionMetrics,
  vertexInteriorAngleDeg,
} from './metrics.js'
import { setEdgeMode } from './path.js'

describe('metrics', () => {
  it('measures straight edge length', () => {
    const vertices = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
    ]
    expect(edgeLength(vertices, 0)).toBeCloseTo(10, 5)
    expect(edgeLength(vertices, 1)).toBeCloseTo(10, 5)
  })

  it('measures square corner angle', () => {
    const vertices = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
    ]
    expect(vertexInteriorAngleDeg(vertices, 1)).toBeCloseTo(90, 1)
  })

  it('includes arc radius and angle in edge metrics', () => {
    const vertices = setEdgeMode(
      [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 10 },
      ],
      0,
      'arc',
    )
    const metrics = getEdgeMetrics(vertices, 0, false)
    expect(metrics.radius).toBeGreaterThan(0)
    expect(metrics.arcAngleDeg).toBeGreaterThan(0)
    expect(formatEdgeMetricLabel(metrics)).toContain('R')
  })

  it('builds metrics for all edges and vertices', () => {
    const vertices = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
    ]
    const all = getPiecePrecisionMetrics(vertices, false)
    expect(all.edges).toHaveLength(2)
    expect(all.vertices).toHaveLength(3)
  })
})
