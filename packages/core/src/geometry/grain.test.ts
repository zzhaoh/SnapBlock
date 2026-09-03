import { describe, expect, it } from 'vitest'
import { grainAngleFromPoint, grainLineEndpoints, normalizeGrainAngleDeg } from './grain.js'

describe('grain line geometry', () => {
  it('normalizes angle to [0, 360)', () => {
    expect(normalizeGrainAngleDeg(370)).toBeCloseTo(10)
    expect(normalizeGrainAngleDeg(-10)).toBeCloseTo(350)
  })

  it('builds horizontal line at 0°', () => {
    const { start, end } = grainLineEndpoints({ x: 10, y: 20 }, 0, 15)
    expect(start).toEqual({ x: -5, y: 20 })
    expect(end).toEqual({ x: 25, y: 20 })
  })

  it('builds vertical-down line at 90°', () => {
    const { start, end } = grainLineEndpoints({ x: 0, y: 0 }, 90, 10)
    expect(start.x).toBeCloseTo(0)
    expect(start.y).toBeCloseTo(-10)
    expect(end.x).toBeCloseTo(0)
    expect(end.y).toBeCloseTo(10)
  })

  it('computes angle from center to point', () => {
    expect(grainAngleFromPoint({ x: 0, y: 0 }, { x: 10, y: 0 })).toBeCloseTo(0)
    expect(grainAngleFromPoint({ x: 0, y: 0 }, { x: 0, y: 10 })).toBeCloseTo(90)
  })
})
