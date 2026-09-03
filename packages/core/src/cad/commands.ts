import type { CadDocument } from './document.js'
import { docAddEntities, docRemoveEntity, docReplaceEntity, touchDocument } from './document.js'
import { moveEntities, type EntityContainer } from './container.js'
import type { CadEntity } from './types.js'
import { cloneEntity } from './entity.js'

/** 命令接口（参考 LibreCAD RS_Undo / RS_Modification） */
export interface CadCommand {
  name: string
  execute(doc: CadDocument): CadDocument
  undo(doc: CadDocument): CadDocument
}

/** 命令栈 */
export interface CommandStack {
  past: CadCommand[]
  future: CadCommand[]
  maxSize: number
}

export function createCommandStack(maxSize = 50): CommandStack {
  return { past: [], future: [], maxSize }
}

export function executeCommand(stack: CommandStack, doc: CadDocument, command: CadCommand): {
  doc: CadDocument
  stack: CommandStack
} {
  const nextDoc = command.execute(doc)
  const past = [...stack.past, command]
  if (past.length > stack.maxSize) past.shift()
  return {
    doc: nextDoc,
    stack: { ...stack, past, future: [] },
  }
}

export function undoCommand(stack: CommandStack, doc: CadDocument): {
  doc: CadDocument
  stack: CommandStack
} | null {
  const command = stack.past[stack.past.length - 1]
  if (!command) return null
  const past = stack.past.slice(0, -1)
  const future = [command, ...stack.future]
  return {
    doc: command.undo(doc),
    stack: { ...stack, past, future },
  }
}

export function redoCommand(stack: CommandStack, doc: CadDocument): {
  doc: CadDocument
  stack: CommandStack
} | null {
  const command = stack.future[0]
  if (!command) return null
  const future = stack.future.slice(1)
  const past = [...stack.past, command]
  return {
    doc: command.execute(doc),
    stack: { ...stack, past, future },
  }
}

export function canUndo(stack: CommandStack): boolean {
  return stack.past.length > 0
}

export function canRedo(stack: CommandStack): boolean {
  return stack.future.length > 0
}

/** 添加实体命令 */
export function createAddEntitiesCommand(entities: CadEntity[]): CadCommand {
  const added = entities.map(cloneEntity)
  const ids = added.map((e) => e.id)
  return {
    name: 'addEntities',
    execute(doc) {
      return docAddEntities(doc, added.map(cloneEntity))
    },
    undo(doc) {
      let next = doc
      for (const id of ids) next = docRemoveEntity(next, id)
      return next
    },
  }
}

/** 删除实体命令 */
export function createRemoveEntitiesCommand(entities: CadEntity[]): CadCommand {
  const removed = entities.map(cloneEntity)
  const ids = removed.map((e) => e.id)
  return {
    name: 'removeEntities',
    execute(doc) {
      let next = doc
      for (const id of ids) next = docRemoveEntity(next, id)
      return next
    },
    undo(doc) {
      return docAddEntities(doc, removed.map(cloneEntity))
    },
  }
}

/** 移动实体命令 */
export function createMoveCommand(entityIds: string[], dx: number, dy: number): CadCommand {
  return {
    name: 'move',
    execute(doc) {
      return touchDocument({
        ...doc,
        container: moveEntities(doc.container, entityIds, dx, dy),
      })
    },
    undo(doc) {
      return touchDocument({
        ...doc,
        container: moveEntities(doc.container, entityIds, -dx, -dy),
      })
    },
  }
}

/** 修改实体命令 */
export function createModifyEntityCommand(
  _entityId: string,
  before: CadEntity,
  after: CadEntity,
): CadCommand {
  return {
    name: 'modify',
    execute(doc) {
      return docReplaceEntity(doc, after)
    },
    undo(doc) {
      return docReplaceEntity(doc, before)
    },
  }
}

/** 批量替换实体（用于顶点编辑） */
export function createBatchModifyCommand(
  before: CadEntity[],
  after: CadEntity[],
): CadCommand {
  const beforeMap = new Map(before.map((e) => [e.id, e]))
  const afterMap = new Map(after.map((e) => [e.id, e]))

  function applyMap(doc: CadDocument, map: Map<string, CadEntity>): CadDocument {
    let next = doc
    for (const [id, entity] of map) {
      if (next.container.entities.has(id)) {
        next = docReplaceEntity(next, cloneEntity(entity))
      }
    }
    return next
  }

  return {
    name: 'batchModify',
    execute(doc) {
      return applyMap(doc, afterMap)
    },
    undo(doc) {
      return applyMap(doc, beforeMap)
    },
  }
}

/** 从 PatternPiece 快照创建命令（兼容现有 undo 模型） */
export function createDocumentSnapshotCommand(
  beforeContainer: EntityContainer,
  afterContainer: EntityContainer,
): CadCommand {
  return {
    name: 'snapshot',
    execute(doc) {
      return touchDocument({ ...doc, container: cloneContainerSnapshot(afterContainer) })
    },
    undo(doc) {
      return touchDocument({ ...doc, container: cloneContainerSnapshot(beforeContainer) })
    },
  }
}

function cloneContainerSnapshot(container: EntityContainer): EntityContainer {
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
