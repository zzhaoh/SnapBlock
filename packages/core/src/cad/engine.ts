import type { PatternPiece, Point2D } from '../types.js'
import type { CadDocument } from './document.js'
import {
  cloneDocument,
  docDeselectAll,
  docGetSelection,
  docSelectEntity,
} from './document.js'
import {
  createAddEntitiesCommand,
  createCommandStack,
  createModifyEntityCommand,
  createMoveCommand,
  createRemoveEntitiesCommand,
  executeCommand,
  redoCommand,
  undoCommand,
  type CommandStack,
  type CadCommand,
} from './commands.js'
import {
  buildDocumentFromPiecesAndDrafts,
  documentToPatternPieces,
  extractDraftEntities,
  clonePatternPieces,
  createReplaceAllPiecesCommand,
  isReplaceAllPiecesCommand,
} from './adapters/pattern.js'
import { cloneEntities, cloneEntity } from './entity.js'
import type { CadEntity } from './types.js'
import { translateEntity } from './transform.js'
import { docReplaceEntity } from './document.js'
import { findSnap, resolvePointer, DEFAULT_SNAP_OPTIONS } from './snap.js'
import type { SnapOptions } from './types.js'
import { renderDocument, type RenderOptions } from './render.js'
import { containerBounds } from './container.js'
import type { SnapResult } from './types.js'

/**
 * CAD 引擎门面（参考 LibreCAD RS_Graphic + RS_Action 协调层）
 * 统一管理文档、命令栈、捕捉与渲染。
 */
export class CadEngine {
  private _document: CadDocument
  private _commandStack: CommandStack
  private _snapEnabled: boolean
  private _snapOptions: SnapOptions
  private _originalPieces: PatternPiece[]
  private _draftEntities: CadEntity[]
  /** 拖拽 / 连续编辑事务起点（mouseup 时提交为一条 undo 命令） */
  private _transactionBefore: PatternPiece[] | null = null
  private _draftTransactionBefore: CadEntity[] | null = null

  constructor(pieces: PatternPiece[] = [], name = 'Pattern', drafts: CadEntity[] = []) {
    this._originalPieces = clonePatternPieces(pieces)
    this._draftEntities = cloneEntities(drafts)
    this._document = buildDocumentFromPiecesAndDrafts(pieces, drafts, name)
    this._commandStack = createCommandStack()
    this._snapEnabled = true
    this._snapOptions = { ...DEFAULT_SNAP_OPTIONS }
  }

  get document(): CadDocument {
    return this._document
  }

  get snapEnabled(): boolean {
    return this._snapEnabled
  }

  setSnapEnabled(enabled: boolean): void {
    this._snapEnabled = enabled
  }

  get snapOptions(): SnapOptions {
    return this._snapOptions
  }

  setSnapOptions(options: Partial<SnapOptions>): void {
    this._snapOptions = { ...this._snapOptions, ...options }
  }

  /** 从 PatternPiece[] + 草稿实体重建文档 */
  loadState(pieces: PatternPiece[], drafts: CadEntity[] = this._draftEntities): void {
    this._originalPieces = clonePatternPieces(pieces)
    this._draftEntities = cloneEntities(drafts)
    this._document = buildDocumentFromPiecesAndDrafts(pieces, drafts, this._document.name)
  }

  /** @deprecated 使用 loadState */
  loadPieces(pieces: PatternPiece[]): void {
    this.loadState(pieces, this._draftEntities)
  }

  getDraftEntities(): CadEntity[] {
    return cloneEntities(this._draftEntities)
  }

  addEntities(entities: CadEntity[]): void {
    if (entities.length === 0) return
    this.runCommand(createAddEntitiesCommand(entities))
  }

  removeEntities(entityIds: string[]): void {
    const toRemove = entityIds
      .map((id) => this._document.container.entities.get(id))
      .filter((e): e is CadEntity => e !== undefined)
    if (toRemove.length === 0) return
    this.runCommand(createRemoveEntitiesCommand(toRemove))
  }

  moveEntities(entityIds: string[], dx: number, dy: number): void {
    if (entityIds.length === 0 || (dx === 0 && dy === 0)) return
    this.runCommand(createMoveCommand(entityIds, dx, dy))
  }

  replaceDraftEntity(entity: CadEntity): void {
    this._document = docReplaceEntity(this._document, entity)
    this.syncStateFromDocument()
  }

  modifyDraftEntity(before: CadEntity, after: CadEntity): void {
    this.runCommand(createModifyEntityCommand(before.id, before, after))
  }

  beginDraftTransaction(): void {
    this._draftTransactionBefore = cloneEntities(this._draftEntities)
  }

  hasDraftTransaction(): boolean {
    return this._draftTransactionBefore !== null
  }

  commitDraftTransaction(): boolean {
    if (!this._draftTransactionBefore) return false
    const before = this._draftTransactionBefore
    this._draftTransactionBefore = null
    const after = this.getDraftEntities()
    if (JSON.stringify(before) === JSON.stringify(after)) return false
    const pieces = this.toPatternPieces()
    this.runCommand(createReplaceAllPiecesCommand(pieces, pieces, before, after))
    return true
  }

  cancelDraftTransaction(): void {
    if (!this._draftTransactionBefore) return
    const before = this._draftTransactionBefore
    this._draftTransactionBefore = null
    this.loadState(this.toPatternPieces(), before)
  }

  moveDraftEntitiesPreview(entityIds: string[], dx: number, dy: number): void {
    if (entityIds.length === 0 || (dx === 0 && dy === 0)) return
    for (const id of entityIds) {
      const ent = this._document.container.entities.get(id)
      if (!ent) continue
      this._document = docReplaceEntity(this._document, translateEntity(ent, dx, dy))
    }
    this.syncStateFromDocument()
  }

  getDraftEntity(entityId: string): CadEntity | undefined {
    const ent = this._document.container.entities.get(entityId)
    return ent && ent.type !== 'patternPiece' ? cloneEntity(ent) : undefined
  }

  private syncStateFromDocument(): void {
    this._draftEntities = extractDraftEntities(this._document)
    this._originalPieces = documentToPatternPieces(this._document, this._originalPieces)
  }

  /** 导出为 PatternPiece[] */
  toPatternPieces(): PatternPiece[] {
    return documentToPatternPieces(this._document, this._originalPieces)
  }

  /** 执行命令并入栈 */
  runCommand(command: CadCommand): void {
    const result = executeCommand(this._commandStack, this._document, command)
    this._document = result.doc
    this._commandStack = result.stack
    if (isReplaceAllPiecesCommand(command)) {
      this._originalPieces = clonePatternPieces(command.afterPieces)
      this._draftEntities = cloneEntities(command.afterDrafts)
    } else {
      this.syncStateFromDocument()
    }
  }

  undo(): boolean {
    const command = this._commandStack.past[this._commandStack.past.length - 1]
    if (!command) return false
    this.cancelTransaction()
    this.cancelDraftTransaction()
    const result = undoCommand(this._commandStack, this._document)
    if (!result) return false
    this._document = result.doc
    this._commandStack = result.stack
    if (isReplaceAllPiecesCommand(command)) {
      this._originalPieces = clonePatternPieces(command.beforePieces)
      this._draftEntities = cloneEntities(command.beforeDrafts)
    } else {
      this.syncStateFromDocument()
    }
    return true
  }

  redo(): boolean {
    const command = this._commandStack.future[0]
    if (!command) return false
    const result = redoCommand(this._commandStack, this._document)
    if (!result) return false
    this._document = result.doc
    this._commandStack = result.stack
    if (isReplaceAllPiecesCommand(command)) {
      this._originalPieces = clonePatternPieces(command.afterPieces)
      this._draftEntities = cloneEntities(command.afterDrafts)
    } else {
      this.syncStateFromDocument()
    }
    return true
  }

  canUndo(): boolean {
    return this._commandStack.past.length > 0
  }

  canRedo(): boolean {
    return this._commandStack.future.length > 0
  }

  /** 捕捉 */
  snap(cursor: Point2D): SnapResult | null {
    if (!this._snapEnabled) return null
    return findSnap(this._document, cursor, this._snapOptions)
  }

  /** 拖拽草稿线端点时优先捕捉其他端点 */
  snapDraftVertex(cursor: Point2D, entityId: string): SnapResult | null {
    if (!this._snapEnabled) return null
    return findSnap(this._document, cursor, {
      ...this._snapOptions,
      modes: ['endpoint', 'intersection'],
      excludeEntityIds: [entityId],
      endpointTolerance: Math.max(this._snapOptions.tolerance, 1.2),
    })
  }

  resolvePointer(cursor: Point2D): Point2D {
    return resolvePointer(this._document, cursor, this._snapEnabled, this._snapOptions)
  }

  resolveDraftVertexPointer(cursor: Point2D, entityId: string): Point2D {
    if (!this._snapEnabled) return cursor
    const snap = this.snapDraftVertex(cursor, entityId)
    return snap?.point ?? cursor
  }

  /** 选择 */
  selectEntity(entityId: string, additive = false): void {
    this._document = docSelectEntity(this._document, entityId, additive)
  }

  deselectAll(): void {
    this._document = docDeselectAll(this._document)
  }

  getSelection() {
    return docGetSelection(this._document)
  }

  /** 渲染 */
  render(options: RenderOptions = {}) {
    const selectedIds = new Set(this._document.container.selection)
    return renderDocument(this._document, {
      ...options,
      selectedEntityIds: selectedIds,
    })
  }

  /** 文档包围盒 */
  getBounds() {
    return containerBounds(this._document.container)
  }

  /** 克隆引擎状态 */
  clone(): CadEngine {
    const engine = new CadEngine(
      this.toPatternPieces(),
      this._document.name,
      this._draftEntities,
    )
    engine._document = cloneDocument(this._document)
    engine._commandStack = { ...this._commandStack, past: [...this._commandStack.past], future: [...this._commandStack.future] }
    engine._snapEnabled = this._snapEnabled
    engine._snapOptions = { ...this._snapOptions }
    engine._originalPieces = clonePatternPieces(this._originalPieces)
    engine._draftEntities = cloneEntities(this._draftEntities)
    return engine
  }

  /** 重置命令栈 */
  resetHistory(): void {
    this._commandStack = createCommandStack()
    this._transactionBefore = null
  }

  /** 开始编辑事务（如拖拽），在 commitTransaction 前多次 loadPieces 合并为一条 undo */
  beginTransaction(): void {
    this._transactionBefore = clonePatternPieces(this.toPatternPieces())
  }

  hasTransaction(): boolean {
    return this._transactionBefore !== null
  }

  /** 提交事务；无变化则丢弃 */
  commitTransaction(): boolean {
    if (!this._transactionBefore) return false
    const before = this._transactionBefore
    this._transactionBefore = null
    const after = this.toPatternPieces()
    if (piecesSnapshotEqual(before, after)) return false
    this.runCommand(
      createReplaceAllPiecesCommand(
        before,
        after,
        this._draftEntities,
        this._draftEntities,
      ),
    )
    return true
  }

  /** 取消事务并恢复起点 */
  cancelTransaction(): void {
    if (!this._transactionBefore) return
    const before = this._transactionBefore
    this._transactionBefore = null
    this.loadState(before, this._draftEntities)
  }
}

function piecesSnapshotEqual(a: PatternPiece[], b: PatternPiece[]): boolean {
  if (a.length !== b.length) return false
  return JSON.stringify(a) === JSON.stringify(b)
}

export function createCadEngine(pieces: PatternPiece[] = [], name?: string): CadEngine {
  return new CadEngine(pieces, name)
}

export function createEmptyCadEngine(name = 'Pattern'): CadEngine {
  return new CadEngine([], name)
}
