import type { Point2D } from '../types.js'
import type { CadEntity, ConstructionLineEntity } from './types.js'
import { DEFAULT_LAYER_IDS } from './types.js'

export function isMirrorLineEntity(entity: CadEntity): entity is ConstructionLineEntity {
  return entity.type === 'constructionLine' && entity.layerId === DEFAULT_LAYER_IDS.mirror
}

export function getMirrorLineSegment(
  entity: ConstructionLineEntity,
): { start: Point2D; end: Point2D } {
  return { start: entity.start, end: entity.end }
}

/** 从选中实体中解析唯一对称轴（仅当恰好选中一条 L6 线时） */
export function resolveSelectedMirrorLine(
  entities: CadEntity[],
  selectedIds: string[],
): ConstructionLineEntity | null {
  const selected = selectedIds
    .map((id) => entities.find((e) => e.id === id))
    .filter((e): e is CadEntity => e !== undefined)
  const mirrorLines = selected.filter(isMirrorLineEntity)
  return mirrorLines.length === 1 ? mirrorLines[0]! : null
}
