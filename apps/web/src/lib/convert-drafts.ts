import {
  clonePatternPieces,
  convertDraftEntitiesToPieces,
  createReplaceAllPiecesCommand,
  draftToPieceFailureMessage,
  type CadEngine,
  type CadEntity,
} from '@snapblock/core'

export type ConvertDraftsResult = { converted: number; message: string | null }

export interface PatternStoreForDraftConvert {
  selectedDraftEntityIds: string[]
  draftEntities: CadEntity[]
  cadEngine: CadEngine
  piecesWithSeam: { id: string; entityId?: string }[]
  selectedPieceIds: string[]
  selectedVertexIndex: number | null
  selectedEdgeIndex: number | null
  markUserEdited(): void
  saveToActiveGarment(): void
  refreshEngine(): void
}

function syncCadSelection(store: PatternStoreForDraftConvert) {
  const firstId = store.selectedPieceIds[0]
  store.cadEngine.deselectAll()
  if (firstId) {
    const view = store.piecesWithSeam.find((p) => p.id === firstId)
    if (view?.entityId) store.cadEngine.selectEntity(view.entityId)
  }
  for (const id of store.selectedDraftEntityIds) {
    store.cadEngine.selectEntity(id, true)
  }
  store.refreshEngine()
}

/** 将选中的辅助图形转为裁片 */
export function convertSelectedDraftsToPiecesAction(
  store: PatternStoreForDraftConvert,
  options?: { pieceName?: string },
): ConvertDraftsResult {
  if (store.selectedDraftEntityIds.length === 0) {
    return { converted: 0, message: '请先选中要转换的图形' }
  }

  const idSet = new Set(store.selectedDraftEntityIds)
  const targets = store.draftEntities.filter((e) => idSet.has(e.id))
  const beforePieces = clonePatternPieces(store.cadEngine.toPatternPieces())
  const beforeDrafts = store.cadEngine.getDraftEntities()
  const baseIndex = beforePieces.length
  const customName = options?.pieceName?.trim()
  const namePrefix = customName || '图形'
  const batch = convertDraftEntitiesToPieces(targets, {
    namePrefix,
    circleSegments: 48,
  })

  if (batch.pieces.length === 0) {
    const reason = batch.skipped[0]?.reason ?? 'unsupported'
    const detail = batch.skipped[0]?.message
    return { converted: 0, message: draftToPieceFailureMessage(reason, detail) }
  }

  const afterPieces = [
    ...beforePieces,
    ...batch.pieces.map((piece, i) => ({
      ...piece,
      name:
        batch.pieces.length === 1 && customName
          ? customName
          : `${namePrefix} ${baseIndex + i + 1}`,
    })),
  ]
  const convertedSet = new Set(batch.convertedEntityIds)
  const afterDrafts = beforeDrafts.filter((e) => !convertedSet.has(e.id))

  store.cadEngine.runCommand(
    createReplaceAllPiecesCommand(beforePieces, afterPieces, beforeDrafts, afterDrafts),
  )
  store.refreshEngine()

  store.selectedDraftEntityIds = []
  store.selectedPieceIds = batch.pieces.map((p) => p.id)
  store.selectedVertexIndex = null
  store.selectedEdgeIndex = null
  syncCadSelection(store)
  store.markUserEdited()
  store.saveToActiveGarment()

  let message: string | null = null
  if (batch.skipped.length > 0) {
    const detail = batch.skipped[0]?.message
    message = `${batch.pieces.length} 个图形已转为裁片；${batch.skipped.length} 个无法转换（${draftToPieceFailureMessage(batch.skipped[0]!.reason, detail)}）`
  }

  return { converted: batch.pieces.length, message }
}
