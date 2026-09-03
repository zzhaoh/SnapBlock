import type { CadEntity } from './types.js'
import {
  addEntity,
  addEntities,
  cloneContainer,
  createContainer,
  deselectAll,
  getEntities,
  getEntity,
  getSelectedEntities,
  removeEntity,
  replaceEntity,
  selectEntity,
  type EntityContainer,
} from './container.js'
import {
  createLayerList,
  getActiveLayer,
  isEntityEditable,
  isEntityVisible,
  isLayerLocked,
  isLayerVisible,
  setActiveLayer,
  type LayerList,
} from './layer.js'

/** CAD 文档（参考 LibreCAD RS_Graphic） */
export interface CadDocument {
  id: string
  name: string
  layers: LayerList
  container: EntityContainer
  /** 单位：cm */
  units: 'cm'
  createdAt: string
  updatedAt: string
}

export function createDocument(name = 'Untitled', id?: string): CadDocument {
  const now = new Date().toISOString()
  return {
    id: id ?? `doc-${Date.now()}`,
    name,
    layers: createLayerList(),
    container: createContainer(),
    units: 'cm',
    createdAt: now,
    updatedAt: now,
  }
}

export function cloneDocument(doc: CadDocument): CadDocument {
  return {
    ...doc,
    layers: { ...doc.layers, layers: doc.layers.layers.map((l) => ({ ...l })) },
    container: cloneContainer(doc.container),
  }
}

export function touchDocument(doc: CadDocument): CadDocument {
  return { ...doc, updatedAt: new Date().toISOString() }
}

export function docAddEntity(doc: CadDocument, entity: CadEntity): CadDocument {
  return touchDocument({
    ...doc,
    container: addEntity(doc.container, entity),
  })
}

export function docAddEntities(doc: CadDocument, entities: CadEntity[]): CadDocument {
  return touchDocument({
    ...doc,
    container: addEntities(doc.container, entities),
  })
}

export function docRemoveEntity(doc: CadDocument, entityId: string): CadDocument {
  return touchDocument({
    ...doc,
    container: removeEntity(doc.container, entityId),
  })
}

export function docReplaceEntity(doc: CadDocument, entity: CadEntity): CadDocument {
  return touchDocument({
    ...doc,
    container: replaceEntity(doc.container, entity),
  })
}

export function docGetEntity(doc: CadDocument, id: string): CadEntity | undefined {
  return getEntity(doc.container, id)
}

export function docGetEntities(doc: CadDocument): CadEntity[] {
  return getEntities(doc.container)
}

export function docGetVisibleEntities(doc: CadDocument): CadEntity[] {
  return getEntities(doc.container).filter((ent) =>
    isEntityVisible(doc.layers, ent.layerId, ent.visible !== false),
  )
}

export function docGetEditableEntities(doc: CadDocument): CadEntity[] {
  return docGetVisibleEntities(doc).filter((ent) =>
    isEntityEditable(doc.layers, ent.layerId, ent.locked),
  )
}

export function docSelectEntity(doc: CadDocument, id: string, additive = false): CadDocument {
  return { ...doc, container: selectEntity(doc.container, id, additive) }
}

export function docDeselectAll(doc: CadDocument): CadDocument {
  return { ...doc, container: deselectAll(doc.container) }
}

export function docGetSelection(doc: CadDocument): CadEntity[] {
  return getSelectedEntities(doc.container)
}

export function docSetActiveLayer(doc: CadDocument, layerId: string): CadDocument {
  return touchDocument({ ...doc, layers: setActiveLayer(doc.layers, layerId) })
}

export function docGetActiveLayer(doc: CadDocument) {
  return getActiveLayer(doc.layers)
}

export function docIsLayerVisible(doc: CadDocument, layerId: string): boolean {
  return isLayerVisible(doc.layers, layerId)
}

export function docIsLayerLocked(doc: CadDocument, layerId: string): boolean {
  return isLayerLocked(doc.layers, layerId)
}

export function docFindPatternPiece(doc: CadDocument, pieceId: string): CadEntity | undefined {
  return getEntities(doc.container).find(
    (e) => e.type === 'patternPiece' && e.pieceId === pieceId,
  )
}

export function docFindPatternPieceEntityId(doc: CadDocument, pieceId: string): string | undefined {
  return docFindPatternPiece(doc, pieceId)?.id
}

/** 按类型过滤实体 */
export function docEntitiesByType<T extends CadEntity['type']>(
  doc: CadDocument,
  type: T,
): Extract<CadEntity, { type: T }>[] {
  return getEntities(doc.container).filter((e): e is Extract<CadEntity, { type: T }> => e.type === type)
}

export function docClear(doc: CadDocument): CadDocument {
  return touchDocument({ ...doc, container: createContainer() })
}
