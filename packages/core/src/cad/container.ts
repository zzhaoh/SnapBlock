import type { Point2D } from '../types.js'
import type { CadEntity } from './types.js'
import { entityBoundingBox, nearestPointOnEntity } from './entity.js'

/** 实体容器（参考 LibreCAD RS_EntityContainer） */
export interface EntityContainer {
  entities: Map<string, CadEntity>
  /** 插入顺序 */
  order: string[]
  /** 当前选中的实体 id */
  selection: Set<string>
  /** 包围盒缓存 */
  bounds: { minX: number; minY: number; maxX: number; maxY: number } | null
}

export function createContainer(): EntityContainer {
  return {
    entities: new Map(),
    order: [],
    selection: new Set(),
    bounds: null,
  }
}

export function cloneContainer(container: EntityContainer): EntityContainer {
  const entities = new Map<string, CadEntity>()
  for (const [id, ent] of container.entities) {
    entities.set(id, structuredClone(ent))
  }
  return {
    entities,
    order: [...container.order],
    selection: new Set(container.selection),
    bounds: container.bounds ? { ...container.bounds } : null,
  }
}

export function getEntity(container: EntityContainer, id: string): CadEntity | undefined {
  return container.entities.get(id)
}

export function getEntities(container: EntityContainer): CadEntity[] {
  return container.order.map((id) => container.entities.get(id)!).filter(Boolean)
}

export function addEntity(container: EntityContainer, entity: CadEntity): EntityContainer {
  if (container.entities.has(entity.id)) return container
  const next = cloneContainer(container)
  next.entities.set(entity.id, entity)
  next.order.push(entity.id)
  next.bounds = null
  return next
}

export function addEntities(container: EntityContainer, entities: CadEntity[]): EntityContainer {
  return entities.reduce((acc, ent) => addEntity(acc, ent), container)
}

export function removeEntity(container: EntityContainer, id: string): EntityContainer {
  if (!container.entities.has(id)) return container
  const next = cloneContainer(container)
  next.entities.delete(id)
  next.order = next.order.filter((oid) => oid !== id)
  next.selection.delete(id)
  next.bounds = null
  return next
}

export function updateEntity(
  container: EntityContainer,
  id: string,
  patch: Partial<CadEntity>,
): EntityContainer {
  const existing = container.entities.get(id)
  if (!existing) return container
  const next = cloneContainer(container)
  next.entities.set(id, { ...existing, ...patch, id: existing.id, type: existing.type } as CadEntity)
  next.bounds = null
  return next
}

export function replaceEntity(container: EntityContainer, entity: CadEntity): EntityContainer {
  if (!container.entities.has(entity.id)) return addEntity(container, entity)
  const next = cloneContainer(container)
  next.entities.set(entity.id, entity)
  next.bounds = null
  return next
}

export function clearContainer(_container: EntityContainer): EntityContainer {
  return createContainer()
}

export function selectEntity(container: EntityContainer, id: string, additive = false): EntityContainer {
  const next = cloneContainer(container)
  if (!additive) next.selection.clear()
  if (container.entities.has(id)) next.selection.add(id)
  return next
}

export function deselectAll(container: EntityContainer): EntityContainer {
  const next = cloneContainer(container)
  next.selection.clear()
  return next
}

export function getSelectedEntities(container: EntityContainer): CadEntity[] {
  return [...container.selection]
    .map((id) => container.entities.get(id))
    .filter((e): e is CadEntity => e !== undefined)
}

export function containerBounds(container: EntityContainer): {
  minX: number
  minY: number
  maxX: number
  maxY: number
} {
  if (container.bounds) return container.bounds
  const entities = getEntities(container)
  if (entities.length === 0) return { minX: 0, minY: 0, maxX: 0, maxY: 0 }

  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity

  for (const ent of entities) {
    const bb = entityBoundingBox(ent)
    minX = Math.min(minX, bb.minX)
    minY = Math.min(minY, bb.minY)
    maxX = Math.max(maxX, bb.maxX)
    maxY = Math.max(maxY, bb.maxY)
  }

  return { minX, minY, maxX, maxY }
}

/** 按图层过滤可见实体 */
export function filterVisibleEntities(
  container: EntityContainer,
  layerVisible: (layerId: string) => boolean,
): CadEntity[] {
  return getEntities(container).filter((ent) => {
    if (ent.visible === false) return false
    return layerVisible(ent.layerId)
  })
}

/** 命中测试：返回距 (x,y) 最近且在阈值内的实体 */
export function hitTestEntities(
  container: EntityContainer,
  x: number,
  y: number,
  tolerance: number,
  layerEditable?: (layerId: string) => boolean,
): CadEntity | null {
  const tolSq = tolerance * tolerance
  let best: { entity: CadEntity; distSq: number } | null = null

  for (const ent of getEntities(container)) {
    if (layerEditable && !layerEditable(ent.layerId)) continue
    if (ent.locked) continue

    if (ent.type === 'patternPiece' || ent.type === 'polyline') {
      const inside = pointInPolyline(x, y, ent.vertices, ent.closed)
      if (inside) return ent
    }

    const { distSq } = nearestPointOnEntity(ent, x, y)
    if (distSq <= tolSq && (!best || distSq < best.distSq)) {
      best = { entity: ent, distSq }
    }
  }

  return best?.entity ?? null
}

function pointInPolyline(
  x: number,
  y: number,
  vertices: { x: number; y: number }[],
  closed: boolean,
): boolean {
  if (!closed || vertices.length < 3) return false
  let inside = false
  const n = vertices.length
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const pi = vertices[i]!
    const pj = vertices[j]!
    const intersect =
      pi.y > y !== pj.y > y &&
      x < ((pj.x - pi.x) * (y - pi.y)) / (pj.y - pi.y + Number.EPSILON) + pi.x
    if (intersect) inside = !inside
  }
  return inside
}

export function moveEntities(
  container: EntityContainer,
  ids: string[],
  dx: number,
  dy: number,
): EntityContainer {
  let next = container
  for (const id of ids) {
    const ent = next.entities.get(id)
    if (!ent) continue
    next = replaceEntity(next, translateEntity(ent, dx, dy))
  }
  return next
}

function translateEntity(entity: CadEntity, dx: number, dy: number): CadEntity {
  const shift = (p: Point2D): Point2D => ({ x: p.x + dx, y: p.y + dy })

  switch (entity.type) {
    case 'point':
      return { ...entity, position: shift(entity.position) }
    case 'line':
    case 'constructionLine':
      return { ...entity, start: shift(entity.start), end: shift(entity.end) }
    case 'arc':
    case 'circle':
      return { ...entity, center: shift(entity.center) }
    case 'polyline':
    case 'patternPiece':
      return {
        ...entity,
        vertices: entity.vertices.map((v) => ({ ...v, x: v.x + dx, y: v.y + dy })),
      }
    default:
      return entity
  }
}
