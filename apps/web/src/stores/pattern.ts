import { defineStore, acceptHMRUpdate } from 'pinia'
import { computed, ref, shallowRef, triggerRef, watch } from 'vue'
import { ALL_BLOCKS, getBlockById } from '@snapblock/blocks'
import {
  DEFAULT_FABRICS,
  CUSTOM_PATTERN_BLOCK_ID,
  DEFAULT_MEASUREMENTS,
  autoLayoutPieces,
  boundingBox,
  buildPatternRenderBundle,
  clonePatternPieces,
  createCadEngine,
  createReplaceAllPiecesCommand,
  flattenVertices,
  getEdgeModeAt,
  insertPatternPieceVertexOnEdge,
  moveVertex,
  piecesToWorldSpace,
  setEdgeMode,
  splitPatternPieceBySegment,
  movePointPickVertex,
  setEdgeLength,
  setArcAngleDeg,
  setArcRadius,
  setVertexInteriorAngle,
  setVertexPosition,
  translateVertices,
  updateArcBulge,
  updateHandle,
  type BlockParams,
  type BodyMeasurements,
  createCircleEntity,
  createLineEntity,
  createMirrorLineEntity,
  createPolylineEntity,
  DEFAULT_LAYER_IDS,
  type CadEngine,
  type CadEntity,
  type CurveDrawMode,
  type GarmentItem,
  type PatternPiece,
  type Point2D,
  normalizeGrainAngleDeg,
  type SnapResult,
  insertDraftPathVertex,
  moveDraftPathVertex,
  moveDraftPointPickVertex,
  setDraftPathEdgeMode,
  updateDraftPathArcBulge,
  updateDraftPathHandle,
  mirrorPatternPiece,
  mirrorPatternPieceAcrossLine,
  separateMirroredPieceIfOverlapping,
  promoteVertexToStructurePoint,
  resolveSelectedMirrorLine,
  isMirrorLineEntity,
  syncStructurePointsFromVertices,
  syncVerticesFromStructurePoints,
  DEFAULT_SNAP_OPTIONS,
  rotatePatternPiece,
  scalePatternPiece,
  setEdgeSeamAllowance,
  type SeamLineView,
  type SnapMode,
  validatePatternPieces,
  buildPieceMeasurementReports,
} from '@snapblock/core'
import { useProjectStore } from '@/stores/project'

export type CanvasTool = 'select' | 'cut' | 'line' | 'rect' | 'circle' | 'mirrorAxis'

function clonePieces(pieces: PatternPiece[]): PatternPiece[] {
  return clonePatternPieces(pieces)
}

/** 用已排版顶点坐标修正 structurePoints（兼容旧数据未随 layout 平移的情况） */
function healStructurePointsInPieces(pieces: PatternPiece[]): PatternPiece[] {
  return pieces.map((piece) => {
    if (!piece.structurePoints?.length) return piece
    return {
      ...piece,
      structurePoints: syncStructurePointsFromVertices(piece.structurePoints, piece.vertices),
    }
  })
}

export const usePatternStore = defineStore('pattern', () => {
  const projectStore = useProjectStore()

  const blockId = ref(ALL_BLOCKS[0]!.id)
  const fabricId = ref(DEFAULT_FABRICS[0]!.id)
  const params = ref<BlockParams>({})
  const seamAllowance = ref(1)
  const showSeamAllowance = ref(true)
  const seamLineView = ref<SeamLineView>('both')
  const showGrainLine = ref(true)

  const editMode = ref(true)
  const precisionMode = ref(false)
  const activeTool = ref<CanvasTool>('select')
  const curveDrawMode = ref<CurveDrawMode>('cubic')
  const selectedPieceIds = ref<string[]>([])
  const selectedPieceId = computed(() => selectedPieceIds.value[0] ?? null)
  const selectedDraftEntityIds = ref<string[]>([])
  const selectedDraftVertexIndex = ref<number | null>(null)
  const selectedDraftEdgeIndex = ref<number | null>(null)
  const selectedVertexIndex = ref<number | null>(null)
  const selectedEdgeIndex = ref<number | null>(null)
  const selectedStructurePointId = ref<string | null>(null)
  /** 当前用于镜像的对称轴（选中裁片后仍保留） */
  const activeMirrorLineId = ref<string | null>(null)
  const cutLineStart = ref<Point2D | null>(null)
  const isUserEdited = ref(false)
  const snapEnabled = ref(true)
  const snapModes = ref<SnapMode[]>([...DEFAULT_SNAP_OPTIONS.modes])
  const gridSize = ref(DEFAULT_SNAP_OPTIONS.gridSize ?? 1)
  const showGrid = ref(true)
  const orthogonalOrigin = ref<Point2D | null>(null)
  const activeSnap = ref<SnapResult | null>(null)

  /** W1.5：CadEngine 为裁片几何唯一数据源 */
  const cadEngine = shallowRef<CadEngine>(createCadEngine([]))

  /** shallowRef 不追踪引擎内部变更，每次 mutate 后 triggerRef 刷新视图 */
  function bumpEngine() {
    if (deferSeam) geometryEpoch += 1
    triggerRef(cadEngine)
  }

  const editablePieces = computed(() => cadEngine.value.toPatternPieces())
  const draftEntities = computed(() => cadEngine.value.getDraftEntities())

  const measurements = computed({
    get: () =>
      projectStore.currentProject?.measurements ?? { ...DEFAULT_MEASUREMENTS },
    set: (value: BodyMeasurements) => projectStore.setProjectMeasurements(value),
  })

  const activeGarmentLabel = computed(() => projectStore.activeGarment?.label ?? '')

  const canUndo = computed(() => cadEngine.value.canUndo())
  const canRedo = computed(() => cadEngine.value.canRedo())

  const block = computed(() => getBlockById(blockId.value))
  const fabric = computed(
    () => DEFAULT_FABRICS.find((f) => f.id === fabricId.value) ?? DEFAULT_FABRICS[0]!,
  )

  const generatedPieces = computed<PatternPiece[]>(() => {
    const b = block.value
    if (!b) return []
    return b.generate(measurements.value, params.value, fabric.value)
  })

  const viewportOptions = computed(() => ({
    seamAllowance: seamAllowance.value,
    showSeamAllowance: showSeamAllowance.value,
    showGrain: showGrainLine.value,
    seamLineView: seamLineView.value,
  }))

  /**
   * 拖动开始后 deferSeam 为 true，但不放进响应式依赖。
   * 选中裁片也会 bump 引擎，且发生在标记置上之前，缓存要到下一帧才重算。
   * 因此只有手势期间几何再次变更（geometryEpoch 增加）才改画净样。
   */
  let deferSeam = false
  let seamPreviewDrawn = false
  let geometryEpoch = 0
  let seamEpochAtGesture = 0
  const seamRevision = ref(0)

  function beginSeamPreview() {
    deferSeam = true
    seamEpochAtGesture = geometryEpoch
  }

  function endSeamPreview() {
    const refresh = deferSeam && seamPreviewDrawn
    deferSeam = false
    seamPreviewDrawn = false
    if (refresh) seamRevision.value += 1
  }

  let loadingGarment = false

  function loadEngineState(
    pieces: PatternPiece[],
    drafts: CadEntity[] = [],
    resetCommandStack = true,
  ) {
    cadEngine.value.loadState(healStructurePointsInPieces(clonePieces(pieces)), drafts)
    if (resetCommandStack) cadEngine.value.resetHistory()
    cadEngine.value.setSnapEnabled(snapEnabled.value)
    syncSnapOptions()
    bumpEngine()
  }

  function syncSnapOptions() {
    cadEngine.value.setSnapOptions({
      modes: snapModes.value,
      gridSize: gridSize.value,
      tolerance: DEFAULT_SNAP_OPTIONS.tolerance,
      orthogonalOrigin: orthogonalOrigin.value ?? undefined,
    })
  }

  function loadEnginePieces(pieces: PatternPiece[], resetCommandStack = true) {
    loadEngineState(pieces, cadEngine.value.getDraftEntities(), resetCommandStack)
  }

  function commitPieces(
    next: PatternPiece[],
    options?: { command?: boolean; before?: PatternPiece[] },
  ) {
    const normalized = clonePieces(next)
    const drafts = cadEngine.value.getDraftEntities()
    if (options?.command) {
      const before = clonePieces(options.before ?? cadEngine.value.toPatternPieces())
      cadEngine.value.runCommand(
        createReplaceAllPiecesCommand(before, normalized, drafts, drafts),
      )
    } else {
      cadEngine.value.loadState(normalized, drafts)
    }
    bumpEngine()
    if (!cadEngine.value.hasTransaction()) {
      isUserEdited.value = true
      saveToActiveGarment()
    }
  }

  function updatePieces(
    updater: (pieces: PatternPiece[]) => PatternPiece[],
    options?: { command?: boolean; before?: PatternPiece[] },
  ) {
    const current = clonePieces(cadEngine.value.toPatternPieces())
    commitPieces(updater(current), options)
  }

  function saveToActiveGarment() {
    if (!projectStore.activeGarmentId) return
    projectStore.updateActiveGarment((g) => ({
      ...g,
      blockId: blockId.value,
      fabricId: fabricId.value,
      params: { ...params.value },
      editablePieces: clonePieces(editablePieces.value),
      draftEntities: cadEngine.value.getDraftEntities(),
      isUserEdited: isUserEdited.value,
      construction: blockId.value === CUSTOM_PATTERN_BLOCK_ID ? g.construction : undefined,
      historyPast: [],
      historyFuture: [],
    }))
  }

  function loadFromGarment(garment: GarmentItem) {
    deferSeam = false
    seamPreviewDrawn = false
    geometryEpoch = 0
    seamEpochAtGesture = 0
    loadingGarment = true
    blockId.value = garment.blockId
    fabricId.value = garment.fabricId
    const b = getBlockById(garment.blockId)
    params.value =
      Object.keys(garment.params).length > 0
        ? { ...b?.defaultParams, ...garment.params }
        : { ...(b?.defaultParams ?? {}) }
    isUserEdited.value = garment.isUserEdited

    if (garment.editablePieces && garment.editablePieces.length > 0) {
      loadEngineState(garment.editablePieces, garment.draftEntities ?? [])
      selectedPieceIds.value = editablePieces.value[0]?.id ? [editablePieces.value[0].id] : []
    } else if (!garment.isUserEdited) {
      syncFromGenerated(false)
    } else {
      loadEnginePieces([])
      selectedPieceIds.value = []
    }

    selectedVertexIndex.value = null
    selectedEdgeIndex.value = null
    cutLineStart.value = null
    loadingGarment = false
  }

  function loadFromActiveGarment() {
    const garment = projectStore.activeGarment
    if (!garment) return
    loadFromGarment(garment)
  }

  function switchGarment(garmentId: string) {
    saveToActiveGarment()
    projectStore.setActiveGarment(garmentId)
    loadFromActiveGarment()
  }

  function resetParams() {
    const b = block.value
    if (b) params.value = { ...b.defaultParams }
  }

  function setBlockId(id: string) {
    if (blockId.value === id) return
    blockId.value = id
    isUserEdited.value = false
    resetParams()
    syncFromGenerated(false)
  }

  function setFabricId(id: string) {
    fabricId.value = id
    if (!isUserEdited.value) syncFromGenerated(false)
    saveToActiveGarment()
  }

  function clearHistory() {
    cadEngine.value.resetHistory()
    bumpEngine()
  }

  /** 拖拽 / 连续编辑开始前调用（合并为一条 undo） */
  function pushHistory() {
    beginSeamPreview()
    cadEngine.value.beginTransaction()
    isUserEdited.value = true
  }

  function pushDraftHistory() {
    beginSeamPreview()
    cadEngine.value.beginDraftTransaction()
    isUserEdited.value = true
  }

  /** 拖拽结束时提交事务（PatternCanvas mouseup） */
  function commitDragSession() {
    let committed = false
    if (cadEngine.value.hasTransaction()) {
      committed = cadEngine.value.commitTransaction() || committed
    }
    if (cadEngine.value.hasDraftTransaction()) {
      committed = cadEngine.value.commitDraftTransaction() || committed
    }
    endSeamPreview()
    if (committed) {
      bumpEngine()
      saveToActiveGarment()
    }
  }

  function undo() {
    if (!cadEngine.value.canUndo()) return
    deferSeam = false
    seamPreviewDrawn = false
    cadEngine.value.cancelTransaction()
    cadEngine.value.cancelDraftTransaction()
    cadEngine.value.undo()
    bumpEngine()
    selectedPieceIds.value = selectedPieceIds.value.filter((id) =>
      editablePieces.value.some((p) => p.id === id),
    )
    if (selectedPieceIds.value.length === 0 && editablePieces.value[0]?.id) {
      selectedPieceIds.value = [editablePieces.value[0].id]
    }
    selectedVertexIndex.value = null
    cutLineStart.value = null
    isUserEdited.value = true
    saveToActiveGarment()
  }

  function redo() {
    if (!cadEngine.value.canRedo()) return
    deferSeam = false
    seamPreviewDrawn = false
    cadEngine.value.redo()
    bumpEngine()
    isUserEdited.value = true
    saveToActiveGarment()
  }

  function syncFromGenerated(persist = true) {
    if (!block.value) return
    isUserEdited.value = false
    clearHistory()
    const local = clonePieces(generatedPieces.value)
    const layouts = autoLayoutPieces(local)
    loadEngineState(piecesToWorldSpace(local, layouts), [])
    selectedPieceIds.value = editablePieces.value[0]?.id ? [editablePieces.value[0].id] : []
    selectedDraftEntityIds.value = []
    selectedVertexIndex.value = null
    cutLineStart.value = null
    if (persist) saveToActiveGarment()
  }

  watch(
    () => projectStore.activeGarmentId,
    () => loadFromActiveGarment(),
    { immediate: true },
  )

  watch(generatedPieces, () => {
    if (loadingGarment || isUserEdited.value) return
    syncFromGenerated()
  }, { deep: true })

  watch(snapEnabled, (enabled) => {
    cadEngine.value.setSnapEnabled(enabled)
    if (!enabled) activeSnap.value = null
  })

  watch(snapModes, () => syncSnapOptions(), { deep: true })
  watch(gridSize, () => syncSnapOptions())
  watch(orthogonalOrigin, () => syncSnapOptions(), { deep: true })

  const patternRender = computed(() => {
    seamRevision.value
    const pieces = editablePieces.value
    const engine = cadEngine.value
    const previewNetOnly = deferSeam && geometryEpoch !== seamEpochAtGesture
    if (previewNetOnly) seamPreviewDrawn = true
    return buildPatternRenderBundle(engine.document, pieces, {
      ...viewportOptions.value,
      previewNetOnly,
    })
  })

  const piecesWithSeam = computed(() => patternRender.value.pieceViews)

  let cachedValidations: ReturnType<typeof validatePatternPieces> = []
  const pieceValidations = computed(() => {
    seamRevision.value
    if (deferSeam) return cachedValidations
    cachedValidations = validatePatternPieces(editablePieces.value, {
      defaultSeamAllowance: seamAllowance.value,
      checkSeam: showSeamAllowance.value,
    })
    return cachedValidations
  })

  const pieceMeasurementReports = computed(() =>
    buildPieceMeasurementReports(editablePieces.value),
  )

  const validationByPieceId = computed(() =>
    new Map(pieceValidations.value.map((v) => [v.pieceId, v])),
  )

  function resolveCanvasPoint(x: number, y: number): Point2D {
    return cadEngine.value.resolvePointer({ x, y })
  }

  function updateSnapPreview(
    x: number,
    y: number,
    options?: { draftEntityId?: string },
  ) {
    if (!snapEnabled.value) {
      activeSnap.value = null
      return
    }
    activeSnap.value = options?.draftEntityId
      ? cadEngine.value.snapDraftVertex({ x, y }, options.draftEntityId)
      : cadEngine.value.snap({ x, y })
  }

  function resolveDraftVertexPoint(entityId: string, x: number, y: number): Point2D {
    return cadEngine.value.resolveDraftVertexPointer({ x, y }, entityId)
  }

  function clearSnapPreview() {
    activeSnap.value = null
  }

  function toggleSnapEnabled() {
    snapEnabled.value = !snapEnabled.value
  }

  function toggleSnapMode(mode: SnapMode) {
    const current = snapModes.value
    if (current.includes(mode)) {
      if (current.length <= 1) return
      snapModes.value = current.filter((m) => m !== mode)
    } else {
      snapModes.value = [...current, mode]
    }
  }

  function setGridSize(size: number) {
    const next = Math.max(0.1, Math.min(10, size))
    gridSize.value = next
  }

  function toggleShowGrid() {
    showGrid.value = !showGrid.value
  }

  function setOrthogonalOrigin(origin: Point2D | null) {
    orthogonalOrigin.value = origin
  }

  function clearOrthogonalOrigin() {
    orthogonalOrigin.value = null
  }

  function syncCadSelection() {
    const firstId = selectedPieceIds.value[0]
    cadEngine.value.deselectAll()
    if (firstId) {
      const view = piecesWithSeam.value.find((p) => p.id === firstId)
      if (view?.entityId) cadEngine.value.selectEntity(view.entityId)
    }
    for (const id of selectedDraftEntityIds.value) {
      cadEngine.value.selectEntity(id, true)
    }
    bumpEngine()
  }

  function selectDraftEntities(entityIds: string[]) {
    selectedDraftEntityIds.value = [...new Set(entityIds)]
    selectedPieceIds.value = []
    selectedVertexIndex.value = null
    selectedEdgeIndex.value = null
    selectedDraftVertexIndex.value = null
    selectedDraftEdgeIndex.value = null
    cutLineStart.value = null
    syncCadSelection()
  }

  function selectDraftEntity(entityId: string | null, options?: { additive?: boolean }) {
    if (!entityId) {
      selectedDraftEntityIds.value = []
    } else if (options?.additive) {
      const next = new Set(selectedDraftEntityIds.value)
      if (next.has(entityId)) next.delete(entityId)
      else next.add(entityId)
      selectedDraftEntityIds.value = [...next]
    } else {
      selectedDraftEntityIds.value = [entityId]
    }
    const ent = entityId ? draftEntities.value.find((e) => e.id === entityId) : null
    if (ent && isMirrorLineEntity(ent)) {
      activeMirrorLineId.value = entityId
    } else if (!options?.additive) {
      activeMirrorLineId.value = null
    }
    selectedPieceIds.value = []
    selectedVertexIndex.value = null
    selectedEdgeIndex.value = null
    selectedDraftVertexIndex.value = null
    selectedDraftEdgeIndex.value = null
    cutLineStart.value = null
    syncCadSelection()
  }

  function selectDraftVertex(entityId: string, vertexIndex: number) {
    selectedDraftEntityIds.value = [entityId]
    selectedDraftVertexIndex.value = vertexIndex
    selectedDraftEdgeIndex.value = null
    selectedPieceIds.value = []
    selectedVertexIndex.value = null
    selectedEdgeIndex.value = null
    syncCadSelection()
  }

  function selectDraftEdge(entityId: string, edgeIndex: number) {
    selectedDraftEntityIds.value = [entityId]
    selectedDraftEdgeIndex.value = edgeIndex
    selectedDraftVertexIndex.value = null
    selectedPieceIds.value = []
    selectedVertexIndex.value = null
    selectedEdgeIndex.value = null
    syncCadSelection()
  }

  function selectAll(pieceIds: string[], draftEntityIds: string[]) {
    selectedPieceIds.value = [...new Set(pieceIds)]
    selectedDraftEntityIds.value = [...new Set(draftEntityIds)]
    selectedVertexIndex.value = null
    selectedEdgeIndex.value = null
    cutLineStart.value = null
    syncCadSelection()
  }

  function selectPieces(pieceIds: string[]) {
    selectedPieceIds.value = [...new Set(pieceIds)]
    selectedDraftEntityIds.value = []
    selectedVertexIndex.value = null
    selectedEdgeIndex.value = null
    cutLineStart.value = null
    syncCadSelection()
  }

  function selectPiece(pieceId: string | null, options?: { additive?: boolean }) {
    if (!pieceId) {
      selectedPieceIds.value = []
    } else if (options?.additive) {
      const next = new Set(selectedPieceIds.value)
      if (next.has(pieceId)) next.delete(pieceId)
      else next.add(pieceId)
      selectedPieceIds.value = [...next]
    } else {
      selectedPieceIds.value = [pieceId]
    }
    selectedDraftEntityIds.value = []
    selectedVertexIndex.value = null
    selectedEdgeIndex.value = null
    selectedStructurePointId.value = null
    cutLineStart.value = null
    syncCadSelection()
  }

  function selectEdge(pieceId: string, edgeIndex: number) {
    selectedPieceIds.value = [pieceId]
    selectedEdgeIndex.value = edgeIndex
    selectedVertexIndex.value = null
    selectedStructurePointId.value = null
    cutLineStart.value = null
  }

  function selectVertex(pieceId: string, index: number) {
    selectedPieceIds.value = [pieceId]
    selectedVertexIndex.value = index
    selectedEdgeIndex.value = null
    selectedStructurePointId.value = null
    const piece = editablePieces.value.find((p) => p.id === pieceId)
    const spId = piece?.vertices[index]?.structurePointId
    if (spId) selectedStructurePointId.value = spId
  }

  function selectStructurePoint(pieceId: string, structurePointId: string) {
    selectedPieceIds.value = [pieceId]
    selectedStructurePointId.value = structurePointId
    selectedEdgeIndex.value = null
    const piece = editablePieces.value.find((p) => p.id === pieceId)
    const vi = piece?.vertices.findIndex((v) => v.structurePointId === structurePointId) ?? -1
    selectedVertexIndex.value = vi >= 0 ? vi : null
  }

  function mutatePieceVertices(
    pieceId: string,
    transform: (vertices: PatternPiece['vertices']) => PatternPiece['vertices'],
  ) {
    const before = clonePieces(cadEngine.value.toPatternPieces())
    updatePieces(
      (pieces) =>
        pieces.map((piece) => {
          if (piece.id !== pieceId) return piece
          const vertices = transform(piece.vertices)
          const structurePoints = piece.structurePoints
            ? syncStructurePointsFromVertices(piece.structurePoints, vertices)
            : undefined
          return {
            ...piece,
            vertices,
            ...(structurePoints ? { structurePoints } : {}),
          }
        }),
      { command: true, before },
    )
  }

  function setSelectedVertexCoords(x: number, y: number) {
    const pieceId = selectedPieceId.value
    const index = selectedVertexIndex.value
    if (!pieceId || index === null) return
    mutatePieceVertices(pieceId, (vertices) => setVertexPosition(vertices, index, x, y))
  }

  function setSelectedVertexAngle(angleDeg: number) {
    const pieceId = selectedPieceId.value
    const index = selectedVertexIndex.value
    if (!pieceId || index === null) return
    mutatePieceVertices(pieceId, (vertices) =>
      setVertexInteriorAngle(vertices, index, angleDeg),
    )
  }

  function setSelectedEdgeLength(length: number) {
    const pieceId = selectedPieceId.value
    const edgeIndex = selectedEdgeIndex.value
    if (!pieceId || edgeIndex === null || length <= 0) return
    mutatePieceVertices(pieceId, (vertices) => setEdgeLength(vertices, edgeIndex, length))
  }

  function setSelectedArcRadius(radius: number) {
    const pieceId = selectedPieceId.value
    const edgeIndex = selectedEdgeIndex.value
    if (!pieceId || edgeIndex === null || radius <= 0) return
    mutatePieceVertices(pieceId, (vertices) => setArcRadius(vertices, edgeIndex, radius))
  }

  function setSelectedArcAngle(angleDeg: number) {
    const pieceId = selectedPieceId.value
    const edgeIndex = selectedEdgeIndex.value
    if (!pieceId || edgeIndex === null) return
    mutatePieceVertices(pieceId, (vertices) => setArcAngleDeg(vertices, edgeIndex, angleDeg))
  }

  function updateVertex(pieceId: string, vertexIndex: number, x: number, y: number) {
    updatePieces((pieces) =>
      pieces.map((piece) => {
        if (piece.id !== pieceId) return piece
        const vertices = moveVertex(piece.vertices, vertexIndex, x, y)
        const structurePoints = piece.structurePoints
          ? syncStructurePointsFromVertices(piece.structurePoints, vertices)
          : undefined
        return {
          ...piece,
          vertices,
          ...(structurePoints ? { structurePoints } : {}),
        }
      }),
    )
  }

  function updatePointPickVertex(pieceId: string, vertexIndex: number, x: number, y: number) {
    updatePieces((pieces) =>
      pieces.map((piece) =>
        piece.id === pieceId
          ? { ...piece, vertices: movePointPickVertex(piece.vertices, vertexIndex, x, y) }
          : piece,
      ),
    )
  }

  function updateHandlePoint(
    pieceId: string,
    vertexIndex: number,
    kind: 'in' | 'out',
    x: number,
    y: number,
  ) {
    updatePieces((pieces) =>
      pieces.map((piece) =>
        piece.id === pieceId
          ? { ...piece, vertices: updateHandle(piece.vertices, vertexIndex, kind, x, y) }
          : piece,
      ),
    )
  }

  function translatePiece(pieceId: string, dx: number, dy: number) {
    if (Math.abs(dx) < 1e-9 && Math.abs(dy) < 1e-9) return
    updatePieces((pieces) =>
      pieces.map((piece) => {
        if (piece.id !== pieceId) return piece
        return {
          ...piece,
          vertices: translateVertices(piece.vertices, dx, dy),
          ...(piece.structurePoints
            ? {
                structurePoints: piece.structurePoints.map((sp) => ({
                  ...sp,
                  x: sp.x + dx,
                  y: sp.y + dy,
                })),
              }
            : {}),
        }
      }),
    )
  }

  function updateStructurePoint(pieceId: string, structurePointId: string, x: number, y: number) {
    updatePieces((pieces) =>
      pieces.map((piece) => {
        if (piece.id !== pieceId || !piece.structurePoints) return piece
        const sp = piece.structurePoints.find((p) => p.id === structurePointId)
        if (!sp || sp.locked) return piece
        const structurePoints = piece.structurePoints.map((p) =>
          p.id === structurePointId ? { ...p, x, y } : p,
        )
        const vertices = syncVerticesFromStructurePoints(piece.vertices, structurePoints)
        return { ...piece, structurePoints, vertices }
      }),
    )
  }

  function toggleStructurePointLock(pieceId: string, structurePointId: string) {
    const before = clonePieces(cadEngine.value.toPatternPieces())
    updatePieces(
      (pieces) =>
        pieces.map((piece) => {
          if (piece.id !== pieceId || !piece.structurePoints) return piece
          return {
            ...piece,
            structurePoints: piece.structurePoints.map((sp) =>
              sp.id === structurePointId ? { ...sp, locked: !sp.locked } : sp,
            ),
          }
        }),
      { command: true, before },
    )
  }

  function setStructurePointCoords(pieceId: string, structurePointId: string, x: number, y: number) {
    const before = clonePieces(cadEngine.value.toPatternPieces())
    updatePieces(
      (pieces) =>
        pieces.map((piece) => {
          if (piece.id !== pieceId || !piece.structurePoints) return piece
          const sp = piece.structurePoints.find((p) => p.id === structurePointId)
          if (!sp || sp.locked) return piece
          const structurePoints = piece.structurePoints.map((p) =>
            p.id === structurePointId ? { ...p, x, y } : p,
          )
          const vertices = syncVerticesFromStructurePoints(piece.vertices, structurePoints)
          return { ...piece, structurePoints, vertices }
        }),
      { command: true, before },
    )
  }

  function resolveActiveMirrorLine() {
    if (activeMirrorLineId.value) {
      const ent = draftEntities.value.find((e) => e.id === activeMirrorLineId.value)
      if (ent && isMirrorLineEntity(ent)) return ent
      activeMirrorLineId.value = null
    }
    return resolveSelectedMirrorLine(draftEntities.value, selectedDraftEntityIds.value)
  }

  function selectedEdgeAxis(piece: PatternPiece): { start: Point2D; end: Point2D } | null {
    const edgeIndex = selectedEdgeIndex.value
    if (edgeIndex === null || selectedPieceId.value !== piece.id) return null
    const count = piece.vertices.length
    if (edgeIndex < 0 || edgeIndex >= count || count < 2) return null
    const from = piece.vertices[edgeIndex]!
    const to = piece.vertices[(edgeIndex + 1) % count]!
    if (Math.hypot(to.x - from.x, to.y - from.y) < 1e-9) return null
    return { start: { x: from.x, y: from.y }, end: { x: to.x, y: to.y } }
  }

  function mirrorSelectedPieces() {
    const ids = selectedPieceIds.value
    if (ids.length === 0) return 0

    if (selectedEdgeIndex.value !== null) {
      const owner = editablePieces.value.find((piece) => piece.id === selectedPieceId.value)
      if (!owner || !selectedEdgeAxis(owner)) return 0
    }

    const edgePiece = editablePieces.value.find((piece) => selectedEdgeAxis(piece))
    const targetIds = edgePiece ? [edgePiece.id] : ids
    const before = clonePieces(cadEngine.value.toPatternPieces())
    const mirrorLine = edgePiece ? null : resolveActiveMirrorLine()
    const newPieces: PatternPiece[] = []
    const gap = 20

    for (const id of targetIds) {
      const piece = editablePieces.value.find((p) => p.id === id)
      if (!piece) continue

      const flat = flattenVertices(piece.vertices)
      const bb = boundingBox(flat)
      const mirrorOpts = {
        newId: `${piece.id}-mirror-${Date.now()}-${newPieces.length}`,
        nameSuffix: ' (镜)' as const,
      }

      let mirrored: PatternPiece
      const edgeAxis = selectedEdgeAxis(piece)
      if (edgeAxis) {
        mirrored = mirrorPatternPieceAcrossLine(piece, edgeAxis.start, edgeAxis.end, mirrorOpts)
      } else if (mirrorLine) {
        mirrored = mirrorPatternPieceAcrossLine(
          piece,
          mirrorLine.start,
          mirrorLine.end,
          mirrorOpts,
        )
        mirrored = separateMirroredPieceIfOverlapping(piece, mirrored, 2)
      } else {
        const axisX = (bb.minX + bb.maxX) / 2
        mirrored = mirrorPatternPiece(piece, axisX, mirrorOpts)
        const mirroredFlat = flattenVertices(mirrored.vertices)
        const mirroredBb = boundingBox(mirroredFlat)
        const dx = bb.maxX + gap - mirroredBb.minX
        mirrored.vertices = translateVertices(mirrored.vertices, dx, 0)
        if (mirrored.structurePoints) {
          mirrored.structurePoints = mirrored.structurePoints.map((sp) => ({
            ...sp,
            x: sp.x + dx,
          }))
        }
      }

      newPieces.push(mirrored)
    }

    if (newPieces.length === 0) return 0

    updatePieces((pieces) => [...pieces, ...newPieces], { command: true, before })
    selectedPieceIds.value = newPieces.map((p) => p.id)
    selectedVertexIndex.value = null
    selectedEdgeIndex.value = null
    selectedStructurePointId.value = null
    return newPieces.length
  }

  function rotateSelectedPieces(angleDeg: number) {
    if (Math.abs(angleDeg) < 1e-9) return 0
    const ids = new Set(selectedPieceIds.value)
    if (ids.size === 0) return 0

    const before = clonePieces(cadEngine.value.toPatternPieces())
    updatePieces(
      (pieces) =>
        pieces.map((p) => (ids.has(p.id) ? rotatePatternPiece(p, angleDeg) : p)),
      { command: true, before },
    )
    return ids.size
  }

  function scaleSelectedPieces(factor: number) {
    if (Math.abs(factor - 1) < 1e-9 || factor <= 0) return 0
    const ids = new Set(selectedPieceIds.value)
    if (ids.size === 0) return 0

    const before = clonePieces(cadEngine.value.toPatternPieces())
    updatePieces(
      (pieces) =>
        pieces.map((p) => (ids.has(p.id) ? scalePatternPiece(p, factor) : p)),
      { command: true, before },
    )
    return ids.size
  }

  function promoteSelectedVertexToStructurePoint(label: string) {
    const pieceId = selectedPieceId.value
    const vertexIndex = selectedVertexIndex.value
    if (!pieceId || vertexIndex === null) return false

    const piece = editablePieces.value.find((p) => p.id === pieceId)
    if (!piece) return false
    if (piece.vertices[vertexIndex]?.structurePointId) return false

    const trimmed = label.trim()
    if (!trimmed) return false

    const before = clonePieces(cadEngine.value.toPatternPieces())
    updatePieces(
      (pieces) =>
        pieces.map((p) =>
          p.id === pieceId ? promoteVertexToStructurePoint(p, vertexIndex, trimmed) : p,
        ),
      { command: true, before },
    )

    const updated = cadEngine.value.toPatternPieces().find((p) => p.id === pieceId)
    const spId = updated?.vertices[vertexIndex]?.structurePointId
    if (spId) selectedStructurePointId.value = spId
    return true
  }

  function addMirrorLine(start: Point2D, end: Point2D) {
    if (Math.hypot(end.x - start.x, end.y - start.y) < 0.1) return
    const entity = createMirrorLineEntity(start, end)
    cadEngine.value.addEntities([entity])
    bumpEngine()
    isUserEdited.value = true
    saveToActiveGarment()
    activeMirrorLineId.value = entity.id
    selectDraftEntity(entity.id)
  }

  function setGrainAngle(pieceId: string, angleDeg: number) {
    const normalized = normalizeGrainAngleDeg(angleDeg)
    updatePieces((pieces) =>
      pieces.map((piece) =>
        piece.id === pieceId ? { ...piece, grainAngle: normalized } : piece,
      ),
    )
  }

  function mutateGrainAngle(pieceId: string, angleDeg: number) {
    const before = clonePieces(cadEngine.value.toPatternPieces())
    const normalized = normalizeGrainAngleDeg(angleDeg)
    updatePieces(
      (pieces) =>
        pieces.map((piece) =>
          piece.id === pieceId ? { ...piece, grainAngle: normalized } : piece,
        ),
      { command: true, before },
    )
  }

  function insertVertexOnEdge(pieceId: string, afterIndex: number, point: Point2D) {
    const before = clonePieces(cadEngine.value.toPatternPieces())
    updatePieces(
      (pieces) =>
        pieces.map((piece) => {
          if (piece.id !== pieceId) return piece
          return insertPatternPieceVertexOnEdge(piece, afterIndex, point)
        }),
      { command: true, before },
    )
  }

  /** 事务内插入顶点（拖拽场景，与 pushHistory 配合） */
  function insertVertexForDrag(
    pieceId: string,
    edgeIndex: number,
    point: Point2D,
  ): number {
    const newVertexIndex = edgeIndex + 1
    updatePieces((pieces) =>
      pieces.map((piece) => {
        if (piece.id !== pieceId) return piece
        return insertPatternPieceVertexOnEdge(piece, edgeIndex, point)
      }),
    )
    selectedPieceIds.value = [pieceId]
    selectedVertexIndex.value = newVertexIndex
    selectedEdgeIndex.value = null
    return newVertexIndex
  }

  function insertAndSelectVertexOnEdge(
    pieceId: string,
    edgeIndex: number,
    point: Point2D,
  ): number {
    const before = clonePieces(cadEngine.value.toPatternPieces())
    const newVertexIndex = edgeIndex + 1
    updatePieces(
      (pieces) =>
        pieces.map((piece) => {
          if (piece.id !== pieceId) return piece
          return insertPatternPieceVertexOnEdge(piece, edgeIndex, point)
        }),
      { command: true, before },
    )
    selectedPieceIds.value = [pieceId]
    selectedVertexIndex.value = newVertexIndex
    selectedEdgeIndex.value = null
    return newVertexIndex
  }

  function applyCurveToEdge(
    pieceId: string,
    edgeIndex: number,
    options?: { toggle?: boolean },
  ) {
    const drawMode = curveDrawMode.value
    if (drawMode === 'pointPickCurve' || drawMode === 'line') return
    const targetMode = drawMode
    const before = clonePieces(cadEngine.value.toPatternPieces())
    updatePieces(
      (pieces) =>
        pieces.map((piece) => {
          if (piece.id !== pieceId) return piece
          const current = getEdgeModeAt(piece.vertices, edgeIndex)
          const nextMode =
            options?.toggle && current === targetMode ? 'line' : targetMode
          if (nextMode === current) return piece
          return { ...piece, vertices: setEdgeMode(piece.vertices, edgeIndex, nextMode) }
        }),
      { command: true, before },
    )
  }

  function setArcBulge(pieceId: string, edgeIndex: number, bulge: number) {
    updatePieces((pieces) =>
      pieces.map((piece) =>
        piece.id === pieceId
          ? { ...piece, vertices: updateArcBulge(piece.vertices, edgeIndex, bulge) }
          : piece,
      ),
    )
  }

  function setCurveDrawMode(mode: CurveDrawMode) {
    curveDrawMode.value = mode
  }

  function addDraftLine(start: Point2D, end: Point2D) {
    if (Math.hypot(end.x - start.x, end.y - start.y) < 0.1) return
    const entity = createLineEntity(start, end, DEFAULT_LAYER_IDS.construction, {
      color: '#1d3557',
      lineWeight: 0.15,
    })
    cadEngine.value.addEntities([entity])
    bumpEngine()
    isUserEdited.value = true
    saveToActiveGarment()
    selectDraftEntity(entity.id)
  }

  function addDraftRect(a: Point2D, b: Point2D) {
    const minX = Math.min(a.x, b.x)
    const maxX = Math.max(a.x, b.x)
    const minY = Math.min(a.y, b.y)
    const maxY = Math.max(a.y, b.y)
    if (maxX - minX < 0.1 || maxY - minY < 0.1) return
    const entity = createPolylineEntity(
      [
        { x: minX, y: minY },
        { x: maxX, y: minY },
        { x: maxX, y: maxY },
        { x: minX, y: maxY },
      ],
      true,
      DEFAULT_LAYER_IDS.construction,
      { color: '#1d3557', lineWeight: 0.15 },
    )
    cadEngine.value.addEntities([entity])
    bumpEngine()
    isUserEdited.value = true
    saveToActiveGarment()
    selectDraftEntity(entity.id)
  }

  function addDraftCircle(center: Point2D, edge: Point2D) {
    const radius = Math.hypot(edge.x - center.x, edge.y - center.y)
    if (radius < 0.1) return
    const entity = {
      ...createCircleEntity(center, radius, DEFAULT_LAYER_IDS.construction),
      color: '#1d3557',
      lineWeight: 0.15,
    }
    cadEngine.value.addEntities([entity])
    bumpEngine()
    isUserEdited.value = true
    saveToActiveGarment()
    selectDraftEntity(entity.id)
  }

  function markUserEdited() {
    isUserEdited.value = true
  }

  function refreshEngine() {
    bumpEngine()
  }

  function mutateDraftEntity(entityId: string, mutator: (entity: CadEntity) => CadEntity | null) {
    const entity = cadEngine.value.getDraftEntity(entityId)
    if (!entity) return
    const next = mutator(entity)
    if (!next) return
    cadEngine.value.replaceDraftEntity(next)
    bumpEngine()
  }

  function translateDraftEntities(entityIds: string[], dx: number, dy: number) {
    if (entityIds.length === 0 || (dx === 0 && dy === 0)) return
    cadEngine.value.moveDraftEntitiesPreview(entityIds, dx, dy)
    bumpEngine()
  }

  function insertDraftVertexForDrag(
    entityId: string,
    edgeIndex: number,
    point: Point2D,
  ): number {
    const vertexIndex = edgeIndex + 1
    mutateDraftEntity(entityId, (entity) => insertDraftPathVertex(entity, edgeIndex, point))
    selectedDraftEntityIds.value = [entityId]
    selectedDraftVertexIndex.value = vertexIndex
    selectedDraftEdgeIndex.value = null
    return vertexIndex
  }

  function applyCurveToDraftEdge(
    entityId: string,
    edgeIndex: number,
    options?: { toggle?: boolean },
  ) {
    const drawMode = curveDrawMode.value
    if (drawMode === 'pointPickCurve' || drawMode === 'line') return
    const before = cadEngine.value.getDraftEntity(entityId)
    if (!before) return
    const after = setDraftPathEdgeMode(before, edgeIndex, drawMode, options)
    if (!after || after === before) return
    cadEngine.value.modifyDraftEntity(before, after)
    bumpEngine()
    isUserEdited.value = true
    saveToActiveGarment()
  }

  function updateDraftVertex(entityId: string, vertexIndex: number, x: number, y: number) {
    mutateDraftEntity(entityId, (entity) => moveDraftPathVertex(entity, vertexIndex, x, y))
  }

  function updateDraftPointPickVertex(
    entityId: string,
    vertexIndex: number,
    x: number,
    y: number,
  ) {
    mutateDraftEntity(entityId, (entity) =>
      moveDraftPointPickVertex(entity, vertexIndex, x, y),
    )
  }

  function updateDraftHandlePoint(
    entityId: string,
    vertexIndex: number,
    kind: 'in' | 'out',
    x: number,
    y: number,
  ) {
    mutateDraftEntity(entityId, (entity) =>
      updateDraftPathHandle(entity, vertexIndex, kind, x, y),
    )
  }

  function setDraftArcBulge(entityId: string, edgeIndex: number, bulge: number) {
    mutateDraftEntity(entityId, (entity) =>
      updateDraftPathArcBulge(entity, edgeIndex, bulge),
    )
  }

  function deleteSelectedPieces() {
    if (selectedPieceIds.value.length === 0) return

    const ids = new Set(selectedPieceIds.value)
    const before = clonePieces(cadEngine.value.toPatternPieces())
    updatePieces(
      (pieces) => pieces.filter((p) => !ids.has(p.id)),
      { command: true, before },
    )
    selectedPieceIds.value = []
    selectedVertexIndex.value = null
    selectedEdgeIndex.value = null
    cadEngine.value.deselectAll()
    bumpEngine()
  }

  function deleteSelectedDraftEntities() {
    if (selectedDraftEntityIds.value.length === 0) return
    cadEngine.value.removeEntities(selectedDraftEntityIds.value)
    selectedDraftEntityIds.value = []
    bumpEngine()
    isUserEdited.value = true
    saveToActiveGarment()
  }

  function deleteSelection() {
    if (selectedVertexIndex.value !== null && selectedPieceIds.value.length === 1) {
      deleteSelectedVertex()
      return
    }
    if (selectedDraftEntityIds.value.length > 0) {
      deleteSelectedDraftEntities()
      return
    }
    deleteSelectedPieces()
  }

  function deleteSelectedVertex() {
    const pieceId = selectedPieceId.value
    const index = selectedVertexIndex.value
    if (!pieceId || index === null) return

    const piece = editablePieces.value.find((p) => p.id === pieceId)
    if (!piece || piece.vertices.length <= 3) return

    const before = clonePieces(cadEngine.value.toPatternPieces())
    updatePieces(
      (pieces) =>
        pieces.map((p) =>
          p.id === pieceId ? {
            ...p,
            vertices: p.vertices.filter((_, i) => i !== index),
            ...(p.edgeSeamAllowances ? {
              edgeSeamAllowances: p.edgeSeamAllowances
                .filter((entry) => entry.edgeIndex !== index)
                .map((entry) => ({ ...entry, edgeIndex: entry.edgeIndex > index ? entry.edgeIndex - 1 : entry.edgeIndex })),
            } : {}),
          } : p,
        ),
      { command: true, before },
    )
    selectedVertexIndex.value = null
  }

  function renamePiece(pieceId: string, name: string) {
    const trimmed = name.trim()
    if (!trimmed) return false
    const piece = editablePieces.value.find((p) => p.id === pieceId)
    if (!piece || piece.name === trimmed) return false

    const before = clonePieces(cadEngine.value.toPatternPieces())
    updatePieces(
      (pieces) =>
        pieces.map((p) => (p.id === pieceId ? { ...p, name: trimmed } : p)),
      { command: true, before },
    )
    return true
  }

  function splitPiece(pieceId: string, cutA: Point2D, cutB: Point2D) {
    const piece = editablePieces.value.find((p) => p.id === pieceId)
    if (!piece) return false

    const result = splitPatternPieceBySegment(piece, cutA, cutB)
    if (!result) return false

    const before = clonePieces(cadEngine.value.toPatternPieces())
    const [partA, partB] = result
    const bbA = boundingBox(flattenVertices(partA.vertices))
    const bbB = boundingBox(flattenVertices(partB.vertices))
    const dx = bbA.maxX - bbB.minX + 20

    const baseName = piece.name
    const idA = `${pieceId}-a-${Date.now()}`
    const idB = `${pieceId}-b-${Date.now()}`
    const newPieces: PatternPiece[] = [
      { ...partA, id: idA, name: `${baseName} A` },
      {
        ...partB,
        id: idB,
        name: `${baseName} B`,
        vertices: translateVertices(partB.vertices, dx, 0),
        ...(partB.structurePoints ? {
          structurePoints: partB.structurePoints.map((point) => ({ ...point, x: point.x + dx })),
        } : {}),
      },
    ]

    updatePieces(
      (pieces) => [...pieces.filter((p) => p.id !== pieceId), ...newPieces],
      { command: true, before },
    )

    selectedPieceIds.value = [idA]
    selectedVertexIndex.value = null
    cutLineStart.value = null
    return true
  }

  function setParam(key: string, value: number) {
    params.value = { ...params.value, [key]: value }
    saveToActiveGarment()
  }

  function setMeasurement(key: keyof BodyMeasurements, value: number) {
    projectStore.setProjectMeasurements({
      ...measurements.value,
      [key]: value,
    })
  }

  function setTool(tool: CanvasTool) {
    activeTool.value = tool
    cutLineStart.value = null
    selectedVertexIndex.value = null
    selectedEdgeIndex.value = null
    selectedStructurePointId.value = null
  }

  function pieceSeamDefault(piece: PatternPiece): number {
    return piece.defaultSeamAllowance ?? seamAllowance.value
  }

  function setSelectedEdgeSeamAllowance(valueCm: number) {
    const pieceId = selectedPieceId.value
    const edgeIndex = selectedEdgeIndex.value
    if (!pieceId || edgeIndex === null) return

    const before = clonePieces(cadEngine.value.toPatternPieces())
    updatePieces(
      (pieces) =>
        pieces.map((piece) => {
          if (piece.id !== pieceId) return piece
          return setEdgeSeamAllowance(piece, edgeIndex, valueCm, pieceSeamDefault(piece))
        }),
      { command: true, before },
    )
  }

  function setPieceDefaultSeamAllowance(pieceId: string, valueCm: number) {
    const trimmed = Math.max(0, valueCm)
    const before = clonePieces(cadEngine.value.toPatternPieces())
    updatePieces(
      (pieces) =>
        pieces.map((piece) => {
          if (piece.id !== pieceId) return piece
          if (Math.abs(trimmed - seamAllowance.value) < 1e-6) {
            const { defaultSeamAllowance: _, ...rest } = piece
            return rest
          }
          return { ...piece, defaultSeamAllowance: trimmed }
        }),
      { command: true, before },
    )
  }

  function clearPieceDefaultSeamAllowance(pieceId: string) {
    const before = clonePieces(cadEngine.value.toPatternPieces())
    updatePieces(
      (pieces) =>
        pieces.map((piece) => {
          if (piece.id !== pieceId) return piece
          const { defaultSeamAllowance: _, ...rest } = piece
          return rest
        }),
      { command: true, before },
    )
  }

  function togglePrecisionMode() {
    precisionMode.value = !precisionMode.value
  }

  return {
    blockId,
    fabricId,
    measurements,
    params,
    seamAllowance,
    showSeamAllowance,
    seamLineView,
    showGrainLine,
    editMode,
    precisionMode,
    activeTool,
    curveDrawMode,
    selectedPieceIds,
    selectedPieceId,
    selectedDraftEntityIds,
    selectedDraftVertexIndex,
    selectedDraftEdgeIndex,
    draftEntities,
    selectedVertexIndex,
    selectedEdgeIndex,
    selectedStructurePointId,
    activeMirrorLineId,
    editablePieces,
    cutLineStart,
    canUndo,
    canRedo,
    snapEnabled,
    snapModes,
    gridSize,
    showGrid,
    activeSnap,
    cadEngine,
    block,
    fabric,
    activeGarmentLabel,
    generatedPieces,
    piecesWithSeam,
    pieceValidations,
    pieceMeasurementReports,
    validationByPieceId,
    setBlockId,
    setFabricId,
    setParam,
    setMeasurement,
    resetParams,
    syncFromGenerated,
    pushHistory,
    pushDraftHistory,
    commitDragSession,
    undo,
    redo,
    switchGarment,
    saveToActiveGarment,
    loadFromActiveGarment,
    selectAll,
    selectPiece,
    selectPieces,
    selectDraftEntity,
    selectDraftEntities,
    selectDraftVertex,
    selectDraftEdge,
    selectEdge,
    selectVertex,
    selectStructurePoint,
    updateStructurePoint,
    toggleStructurePointLock,
    setStructurePointCoords,
    mirrorSelectedPieces,
    rotateSelectedPieces,
    scaleSelectedPieces,
    promoteSelectedVertexToStructurePoint,
    setSelectedVertexCoords,
    setSelectedVertexAngle,
    setSelectedEdgeLength,
    setSelectedArcRadius,
    setSelectedArcAngle,
    updateVertex,
    updatePointPickVertex,
    updateHandlePoint,
    translatePiece,
    setGrainAngle,
    mutateGrainAngle,
    insertVertexOnEdge,
    insertVertexForDrag,
    insertAndSelectVertexOnEdge,
    applyCurveToEdge,
    setArcBulge,
    setCurveDrawMode,
    addDraftLine,
    addDraftRect,
    addDraftCircle,
    addMirrorLine,
    translateDraftEntities,
    insertDraftVertexForDrag,
    applyCurveToDraftEdge,
    updateDraftVertex,
    updateDraftPointPickVertex,
    updateDraftHandlePoint,
    setDraftArcBulge,
    markUserEdited,
    refreshEngine,
    deleteSelection,
    deleteSelectedPieces,
    deleteSelectedDraftEntities,
    deleteSelectedVertex,
    renamePiece,
    splitPiece,
    setTool,
    togglePrecisionMode,
    setSelectedEdgeSeamAllowance,
    setPieceDefaultSeamAllowance,
    clearPieceDefaultSeamAllowance,
    resolveCanvasPoint,
    resolveDraftVertexPoint,
    updateSnapPreview,
    clearSnapPreview,
    toggleSnapEnabled,
    toggleSnapMode,
    setGridSize,
    toggleShowGrid,
    setOrthogonalOrigin,
    clearOrthogonalOrigin,
  }
})

if (import.meta.hot) {
  import.meta.hot.accept(acceptHMRUpdate(usePatternStore, import.meta.hot))
}
