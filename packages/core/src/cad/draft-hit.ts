import { pointInPolygon } from '../geometry/point.js'
import { entityBoundingBox, polylineToPoints } from './entity.js'
import type { CadEntity } from './types.js'

function distToSegment(
  x: number,
  y: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax
  const dy = by - ay
  const lenSq = dx * dx + dy * dy
  if (lenSq < 1e-12) return Math.hypot(x - ax, y - ay)
  let t = ((x - ax) * dx + (y - ay) * dy) / lenSq
  t = Math.max(0, Math.min(1, t))
  const px = ax + t * dx
  const py = ay + t * dy
  return Math.hypot(x - px, y - py)
}

/** 点击是否命中草稿实体（线/矩形/圆等） */
export function hitTestDraftEntity(
  x: number,
  y: number,
  entity: CadEntity,
  tolerance = 0.45,
): boolean {
  switch (entity.type) {
    case 'line':
    case 'constructionLine':
      return distToSegment(x, y, entity.start.x, entity.start.y, entity.end.x, entity.end.y) <= tolerance

    case 'circle': {
      const d = Math.hypot(x - entity.center.x, y - entity.center.y)
      return Math.abs(d - entity.radius) <= tolerance || d < entity.radius
    }

    case 'polyline': {
      const pts = polylineToPoints(entity.vertices, false)
      if (entity.closed && pts.length >= 3) {
        return pointInPolygon(x, y, pts)
      }
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i]!
        const b = pts[i + 1]!
        if (distToSegment(x, y, a.x, a.y, b.x, b.y) <= tolerance) return true
      }
      return false
    }

    default: {
      const bb = entityBoundingBox(entity)
      return x >= bb.minX - tolerance && x <= bb.maxX + tolerance && y >= bb.minY - tolerance && y <= bb.maxY + tolerance
    }
  }
}

/** 从后往前命中测试，返回实体 id */
export function hitTestDraftEntities(
  x: number,
  y: number,
  entities: CadEntity[],
  tolerance = 0.45,
): string | null {
  for (let i = entities.length - 1; i >= 0; i--) {
    const ent = entities[i]!
    if (hitTestDraftEntity(x, y, ent, tolerance)) return ent.id
  }
  return null
}
