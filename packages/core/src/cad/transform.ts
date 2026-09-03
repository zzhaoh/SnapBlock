import type { Point2D } from '../types.js'
import type { ArcEntity, CadEntity, CircleEntity, PatternPieceEntity, PolylineEntity, PolylineVertex } from './types.js'

/** 绕点旋转（弧度） */
export function rotatePoint(p: Point2D, center: Point2D, angleRad: number): Point2D {
  const cos = Math.cos(angleRad)
  const sin = Math.sin(angleRad)
  const dx = p.x - center.x
  const dy = p.y - center.y
  return {
    x: center.x + dx * cos - dy * sin,
    y: center.y + dx * sin + dy * cos,
  }
}

export function rotateEntity(entity: CadEntity, center: Point2D, angleRad: number): CadEntity {
  switch (entity.type) {
    case 'point':
      return { ...entity, position: rotatePoint(entity.position, center, angleRad) }
    case 'line':
    case 'constructionLine':
      return {
        ...entity,
        start: rotatePoint(entity.start, center, angleRad),
        end: rotatePoint(entity.end, center, angleRad),
      }
    case 'circle':
      return { ...entity, center: rotatePoint(entity.center, center, angleRad) }
    case 'arc':
      return {
        ...entity,
        center: rotatePoint(entity.center, center, angleRad),
        startAngle: entity.startAngle + angleRad,
        endAngle: entity.endAngle + angleRad,
      }
    case 'polyline':
    case 'patternPiece':
      return {
        ...entity,
        vertices: entity.vertices.map((v) => rotatePoint(v, center, angleRad)),
        ...(entity.type === 'patternPiece' && entity.grainAngle !== undefined
          ? { grainAngle: entity.grainAngle + (angleRad * 180) / Math.PI }
          : {}),
      } as PolylineEntity | PatternPieceEntity
    default:
      return entity
  }
}

export function scaleEntity(entity: CadEntity, center: Point2D, factor: number): CadEntity {
  const scale = (p: Point2D): Point2D => ({
    x: center.x + (p.x - center.x) * factor,
    y: center.y + (p.y - center.y) * factor,
  })

  switch (entity.type) {
    case 'point':
      return { ...entity, position: scale(entity.position) }
    case 'line':
    case 'constructionLine':
      return { ...entity, start: scale(entity.start), end: scale(entity.end) }
    case 'circle':
      return { ...entity, center: scale(entity.center), radius: entity.radius * factor }
    case 'arc':
      return {
        ...entity,
        center: scale(entity.center),
        radius: entity.radius * Math.abs(factor),
      } as ArcEntity
    case 'polyline':
    case 'patternPiece':
      return {
        ...entity,
        vertices: entity.vertices.map((v) => scale(v)),
      } as PolylineEntity | PatternPieceEntity
    default:
      return entity
  }
}

export function mirrorEntity(entity: CadEntity, axisX: number): CadEntity {
  const mirror = (p: Point2D): Point2D => ({ x: 2 * axisX - p.x, y: p.y })

  switch (entity.type) {
    case 'point':
      return { ...entity, position: mirror(entity.position) }
    case 'line':
    case 'constructionLine':
      return { ...entity, start: mirror(entity.start), end: mirror(entity.end) }
    case 'circle':
      return { ...entity, center: mirror(entity.center) }
    case 'arc':
      return {
        ...entity,
        center: mirror(entity.center),
        startAngle: Math.PI - entity.endAngle,
        endAngle: Math.PI - entity.startAngle,
        counterClockwise: !entity.counterClockwise,
      } as ArcEntity
    case 'polyline':
    case 'patternPiece': {
      const mirrored: PolylineVertex[] = entity.vertices
        .map((v) => ({ x: 2 * axisX - v.x, y: v.y, bulge: v.bulge }))
        .reverse()
      const withBulge: PolylineVertex[] = mirrored.map((v, i, arr) => {
        const prev = arr[(i - 1 + arr.length) % arr.length]
        return { ...v, bulge: prev?.bulge !== undefined ? -prev.bulge : v.bulge }
      })
      return {
        ...entity,
        vertices: withBulge,
        ...(entity.type === 'patternPiece' && entity.grainAngle !== undefined
          ? { grainAngle: -entity.grainAngle }
          : {}),
      } as PolylineEntity | PatternPieceEntity
    }
    default:
      return entity
  }
}

export function translateEntity(entity: CadEntity, dx: number, dy: number): CadEntity {
  const shift = (p: Point2D): Point2D => ({ x: p.x + dx, y: p.y + dy })

  switch (entity.type) {
    case 'point':
      return { ...entity, position: shift(entity.position) }
    case 'line':
    case 'constructionLine':
      return { ...entity, start: shift(entity.start), end: shift(entity.end) }
    case 'circle':
      return { ...entity, center: shift(entity.center) } as CircleEntity
    case 'arc':
      return { ...entity, center: shift(entity.center) } as ArcEntity
    case 'polyline':
    case 'patternPiece':
      return {
        ...entity,
        vertices: entity.vertices.map((v) => ({ ...v, x: v.x + dx, y: v.y + dy })),
      } as PolylineEntity | PatternPieceEntity
    default:
      return entity
  }
}

export function degreesToRadians(deg: number): number {
  return (deg * Math.PI) / 180
}

export function radiansToDegrees(rad: number): number {
  return (rad * 180) / Math.PI
}
