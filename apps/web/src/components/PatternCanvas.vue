<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import type { Stage } from 'konva/lib/Stage'
import {
  boundingBox,
  buildPathData,
  bulgeFromMidpoint,
  centroid,
  CURVE_DRAW_MODE_OPTIONS,
  draftEntityToPath,
  findDraftEdgeInsertPoint,
  findEdgeInsertPoint,
  formatEdgeMetricLabel,
  formatVertexMetricLabel,
  getHandleGuides,
  getPiecePrecisionMetrics,
  grainLineEndpoints,
  grainAngleFromPoint,
  isDraftMovable,
  isEditableDraftPath,
  isMirrorLineEntity,
  nearestDraftPathEdge,
  nearestPathEdge,
  pointInPolygon,
  sampleEdgePolyline,
  hitTestDraftEntities,
  entityBoundingBox,
  type CadEntity,
} from '@snapblock/core'
import { usePatternStore } from '@/stores/pattern'
import { useProjectStore } from '@/stores/project'
import { convertSelectedDraftsToPiecesAction } from '@/lib/convert-drafts'
import {
  buildHorizontalRulerTicks,
  buildVerticalRulerTicks,
  computeMajorGridStepCm,
  computeRulerStepCm,
  isCmPrecisionGrid,
  isMajorGridLine,
  shouldDrawCmMinorGrid,
} from '@/lib/grid-ruler'

const store = usePatternStore()
const projectStore = useProjectStore()
const {
  piecesWithSeam,
  block,
  editMode,
  precisionMode,
  activeTool,
  selectedPieceId,
  selectedPieceIds,
  selectedDraftEntityIds,
  selectedDraftVertexIndex,
  selectedDraftEdgeIndex,
  draftEntities,
  selectedVertexIndex,
  selectedEdgeIndex,
  selectedStructurePointId,
  cutLineStart,
  curveDrawMode,
  snapEnabled,
  activeSnap,
  showGrid,
  gridSize,
  showGrainLine,
  seamLineView,
  showSeamAllowance,
  validationByPieceId,
} = storeToRefs(store)
const { activeMirrorLineId } = storeToRefs(store)
const showCutLine = computed(
  () => showSeamAllowance.value && (seamLineView.value === 'both' || seamLineView.value === 'cut'),
)
const showNetLine = computed(
  () => seamLineView.value === 'both' || seamLineView.value === 'net',
)

const stageRef = ref<{ getStage: () => Stage } | null>(null)
const viewportRef = ref<HTMLElement | null>(null)
const stageConfig = computed(() => ({
  width: stageSize.value.width,
  height: stageSize.value.height,
  pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
}))

const stageSize = ref({ width: 800, height: 600 })
const scale = ref(1)
const offset = ref({ x: 40, y: 40 })
const labelHeightCm = computed(() => 11 / scale.value)

defineExpose({ labelHeightCm })

/** 编辑柄尺寸（裁片坐标 cm，随画布缩放；仅 UI，不参与 CadEngine 几何） */
const EDIT_HANDLE_CM = {
  vertex: 0.25,
  vertexSelected: 0.32,
  control: 0.2,
  grain: 0.28,
  stroke: 0.04,
  edgeHighlight: 0.1,
  snap: 0.2,
} as const

const viewportGroupConfig = computed(() => ({
  x: offset.value.x,
  y: offset.value.y,
  scaleX: scale.value,
  scaleY: scale.value,
}))

const labelStepCm = computed(() => computeRulerStepCm(gridSize.value, scale.value))
const majorGridStepCm = computed(() => computeMajorGridStepCm(gridSize.value, labelStepCm.value))
const cmPrecisionGrid = computed(() => isCmPrecisionGrid(gridSize.value, labelStepCm.value))

const gridLineStyle = computed(() => {
  const s = scale.value
  const cmMode = cmPrecisionGrid.value
  return (major: boolean) => ({
    stroke: major ? (cmMode ? '#a8a8a4' : '#c8c8c4') : cmMode ? '#cfcfca' : '#dcdcd6',
    strokeWidth: (major ? (cmMode ? 1.5 : 1) : cmMode ? 1 : 0.75) / s,
  })
})

const gridLines = computed(() => {
  if (!showGrid.value) return []
  const gs = gridSize.value
  const s = scale.value
  const ox = offset.value.x
  const oy = offset.value.y
  const w = stageSize.value.width
  const h = stageSize.value.height
  const minX = -ox / s
  const maxX = (w - ox) / s
  const minY = -oy / s
  const maxY = (h - oy) / s
  const majorStep = majorGridStepCm.value
  const drawMinor = shouldDrawCmMinorGrid(gs, s, labelStepCm.value)
  const lines: { points: number[]; major: boolean }[] = []

  if (drawMinor) {
    const startX = Math.floor(minX / gs) * gs
    for (let x = startX; x <= maxX + gs * 0.01; x += gs) {
      lines.push({
        points: [x, minY, x, maxY],
        major: isMajorGridLine(x, majorStep),
      })
    }
    const startY = Math.floor(minY / gs) * gs
    for (let y = startY; y <= maxY + gs * 0.01; y += gs) {
      lines.push({
        points: [minX, y, maxX, y],
        major: isMajorGridLine(y, majorStep),
      })
    }
  } else {
    const startX = Math.floor(minX / majorStep) * majorStep
    for (let x = startX; x <= maxX + majorStep * 0.01; x += majorStep) {
      lines.push({ points: [x, minY, x, maxY], major: true })
    }
    const startY = Math.floor(minY / majorStep) * majorStep
    for (let y = startY; y <= maxY + majorStep * 0.01; y += majorStep) {
      lines.push({ points: [minX, y, maxX, y], major: true })
    }
  }
  return lines
})

const rulerTicksH = computed(() => {
  if (!showGrid.value) return []
  const s = scale.value
  const ox = offset.value.x
  const w = stageSize.value.width
  const minX = -ox / s
  const maxX = (w - ox) / s
  return buildHorizontalRulerTicks(minX, maxX, ox, s, gridSize.value, w)
})

const rulerTicksV = computed(() => {
  if (!showGrid.value) return []
  const s = scale.value
  const oy = offset.value.y
  const h = stageSize.value.height
  const minY = -oy / s
  const maxY = (h - oy) / s
  return buildVerticalRulerTicks(minY, maxY, oy, s, gridSize.value, h)
})

function beginVertexDrag(pieceId: string, vertexIndex: number) {
  const piece = piecesWithSeam.value.find((p) => p.id === pieceId)
  const vertex = piece?.vertices[vertexIndex]
  if (vertex) store.setOrthogonalOrigin({ x: vertex.x, y: vertex.y })
  vertexDrag.value = { pieceId, vertexIndex }
  handleDrag.value = null
  pieceDrag.value = null
}
const cutLineEnd = ref<{ x: number; y: number } | null>(null)
const isPanning = ref(false)
const panState = ref<{ startX: number; startY: number; offsetX: number; offsetY: number } | null>(
  null,
)
const vertexDrag = ref<{ pieceId: string; vertexIndex: number } | null>(null)
const handleDrag = ref<{
  pieceId: string
  vertexIndex: number
  edgeIndex?: number
  kind: 'in' | 'out' | 'quad' | 'arc'
} | null>(null)
const grainDrag = ref<{ pieceId: string } | null>(null)
const pieceDrag = ref<{ pieceId: string; lastX: number; lastY: number } | null>(null)
const draftDrag = ref<{ entityIds: string[]; lastX: number; lastY: number } | null>(null)
const draftVertexDrag = ref<{ entityId: string; vertexIndex: number } | null>(null)
const draftHandleDrag = ref<{
  entityId: string
  vertexIndex: number
  edgeIndex?: number
  kind: 'in' | 'out' | 'quad' | 'arc'
} | null>(null)
const structurePointDrag = ref<{ pieceId: string; structurePointId: string } | null>(null)
const marqueeSelect = ref<{ x1: number; y1: number; x2: number; y2: number } | null>(null)
const shapeDraw = ref<{ start: { x: number; y: number }; end: { x: number; y: number } } | null>(
  null,
)
const dragMoved = ref(false)
const conversionNotice = ref<string | null>(null)
const convertPieceName = ref('')
let conversionNoticeTimer: ReturnType<typeof setTimeout> | null = null

function showConversionNotice(message: string | null) {
  conversionNotice.value = message
  if (conversionNoticeTimer) clearTimeout(conversionNoticeTimer)
  if (message) {
    conversionNoticeTimer = setTimeout(() => {
      conversionNotice.value = null
      conversionNoticeTimer = null
    }, 4000)
  }
}

function onMirrorPieces() {
  const count = store.mirrorSelectedPieces()
  if (count > 0) {
    showConversionNotice(`已镜像 ${count} 片裁片`)
  }
}

function onStructurePointMouseDown(
  pieceId: string,
  structurePointId: string,
  locked: boolean | undefined,
  e: { evt?: MouseEvent; cancelBubble?: boolean },
) {
  if (!editMode.value || activeTool.value !== 'select') return
  if (e.evt?.button !== 0) return
  if (locked) return
  e.cancelBubble = true
  store.selectStructurePoint(pieceId, structurePointId)
  store.pushHistory()
  structurePointDrag.value = { pieceId, structurePointId }
  vertexDrag.value = null
  handleDrag.value = null
  pieceDrag.value = null
  draftDrag.value = null
  dragMoved.value = false
}

function onConvertDraftsToPieces() {
  const { converted, message } = convertSelectedDraftsToPiecesAction(store, {
    pieceName: convertPieceName.value,
  })
  if (converted > 0 && !message) {
    showConversionNotice(`已转为 ${converted} 个裁片，可继续编辑曲线与缝份`)
  } else if (message) {
    showConversionNotice(message)
  }
}

const canConvertDrafts = computed(() => selectedDraftEntityIds.value.length > 0)

const canMirrorPieces = computed(() => selectedPieceIds.value.length > 0)

const selectedStructurePoints = computed(() => {
  if (!selectedPieceId.value) return []
  const piece = piecesWithSeam.value.find((p) => p.id === selectedPieceId.value)
  if (!piece?.structurePoints?.length) return []
  return piece.structurePoints.map((sp) => {
    const bound = piece.vertices.find((v) => v.structurePointId === sp.id)
    if (bound) return { ...sp, x: bound.x, y: bound.y }
    return sp
  })
})

const isDrawTool = computed(() =>
  ['line', 'rect', 'circle', 'mirrorAxis'].includes(activeTool.value),
)

function isDraftSelected(entityId: string) {
  return selectedDraftEntityIds.value.includes(entityId)
}

const PIECE_COLORS = ['#40916c', '#52b788', '#74c69d', '#95d5b2', '#0077b6', '#0096c7']

const layoutItems = computed(() =>
  piecesWithSeam.value.map((piece, index) => {
    const c = centroid(piece.flatPoints)
    const grain = grainLineEndpoints(c, piece.grainAngle ?? 0)
    const validation = validationByPieceId.value.get(piece.id)
    return {
      id: piece.id,
      name: piece.name,
      color: PIECE_COLORS[index % PIECE_COLORS.length],
      vertices: piece.vertices,
      pathData: piece.pathData,
      seamPathData: piece.seamPathData,
      flatPoints: piece.flatPoints,
      grainAngle: piece.grainAngle ?? 0,
      centerX: c.x,
      centerY: c.y,
      grainX1: grain.start.x,
      grainY1: grain.start.y,
      grainX2: grain.end.x,
      grainY2: grain.end.y,
      labelX: c.x,
      labelY: c.y,
      invalid: validation ? !validation.valid : false,
      hasWarning: validation
        ? validation.valid && validation.issues.some((i) => i.severity === 'warning')
        : false,
    }
  }),
)

const selectedHandleGuides = computed(() => {
  if (!selectedPieceId.value) return []
  const piece = piecesWithSeam.value.find((p) => p.id === selectedPieceId.value)
  return piece ? getHandleGuides(piece.vertices) : []
})

const selectedLayout = computed(() => {
  if (selectedPieceIds.value.length !== 1) return null
  return layoutItems.value.find((item) => item.id === selectedPieceIds.value[0]) ?? null
})

const selectedDraftLayout = computed(() => {
  if (selectedDraftEntityIds.value.length !== 1) return null
  const ent = draftEntities.value.find((e) => e.id === selectedDraftEntityIds.value[0])
  if (!ent || !isEditableDraftPath(ent)) return null
  const path = draftEntityToPath(ent)
  if (!path) return null
  return { id: ent.id, vertices: path.vertices, closed: path.closed }
})

const selectedDraftHandleGuides = computed(() => {
  if (!selectedDraftLayout.value) return []
  return getHandleGuides(selectedDraftLayout.value.vertices, selectedDraftLayout.value.closed)
})

const selectedDraftEdgePoints = computed(() => {
  if (selectedDraftEdgeIndex.value === null || !selectedDraftLayout.value) return null
  const polyline = sampleEdgePolyline(
    selectedDraftLayout.value.vertices,
    selectedDraftEdgeIndex.value,
    selectedDraftLayout.value.closed,
  )
  const points: number[] = []
  for (const p of polyline) points.push(p.x, p.y)
  return points.length >= 4 ? points : null
})

function isPieceSelected(pieceId: string) {
  return selectedPieceIds.value.includes(pieceId)
}

const marqueeRect = computed(() => {
  if (!marqueeSelect.value) return null
  const { x1, y1, x2, y2 } = marqueeSelect.value
  return {
    x: Math.min(x1, x2),
    y: Math.min(y1, y2),
    width: Math.abs(x2 - x1),
    height: Math.abs(y2 - y1),
  }
})

const selectedEdgePoints = computed(() => {
  if (selectedEdgeIndex.value === null || !selectedLayout.value) return null
  const polyline = sampleEdgePolyline(
    selectedLayout.value.vertices,
    selectedEdgeIndex.value,
  )
  const points: number[] = []
  for (const p of polyline) points.push(p.x, p.y)
  return points.length >= 4 ? points : null
})

interface PrecisionLabel {
  pieceId: string
  key: string
  x: number
  y: number
  text: string
  kind: 'edge' | 'vertex'
}

const precisionLabels = computed<PrecisionLabel[]>(() => {
  if (!precisionMode.value) return []

  return layoutItems.value.flatMap((item) => {
    const metrics = getPiecePrecisionMetrics(item.vertices)
    const labels: PrecisionLabel[] = []

    for (const edge of metrics.edges) {
      labels.push({
        pieceId: item.id,
        key: `e-${edge.edgeIndex}`,
        x: edge.labelOffset.x,
        y: edge.labelOffset.y,
        text: formatEdgeMetricLabel(edge),
        kind: 'edge',
      })
    }

    for (const vertex of metrics.vertices) {
      labels.push({
        pieceId: item.id,
        key: `v-${vertex.vertexIndex}`,
        x: vertex.labelOffset.x,
        y: vertex.labelOffset.y,
        text: formatVertexMetricLabel(vertex),
        kind: 'vertex',
      })
    }

    return labels
  })
})

const cutPreviewLine = computed(() => {
  if (activeTool.value !== 'cut' || !cutLineStart.value || !cutLineEnd.value) return null
  const a = cutLineStart.value
  const b = cutLineEnd.value
  return [a.x, a.y, b.x, b.y]
})

const shapePreview = computed(() => {
  if (!shapeDraw.value || !isDrawTool.value) return null
  const a = shapeDraw.value.start
  const b = shapeDraw.value.end
  if (activeTool.value === 'line' || activeTool.value === 'mirrorAxis') {
    return {
      kind: 'line' as const,
      points: [a.x, a.y, b.x, b.y],
      stroke: activeTool.value === 'mirrorAxis' ? '#c9184a' : '#457b9d',
    }
  }
  if (activeTool.value === 'rect') {
    const minX = Math.min(a.x, b.x)
    const maxX = Math.max(a.x, b.x)
    const minY = Math.min(a.y, b.y)
    const maxY = Math.max(a.y, b.y)
    return {
      kind: 'rect' as const,
      points: [minX, minY, maxX, minY, maxX, maxY, minX, maxY, minX, minY],
    }
  }
  if (activeTool.value === 'circle') {
    const radius = Math.hypot(b.x - a.x, b.y - a.y)
    return { kind: 'circle' as const, cx: a.x, cy: a.y, r: radius }
  }
  return null
})

function draftPathData(entity: CadEntity): string | null {
  const path = draftEntityToPath(entity)
  if (!path || path.vertices.length < 2) return null
  return buildPathData(path.vertices, path.closed)
}

function draftStroke(entity: CadEntity): string {
  const selected =
    isDraftSelected(entity.id) ||
    (isMirrorLineEntity(entity) && activeMirrorLineId.value === entity.id)
  if (isMirrorLineEntity(entity)) return selected ? '#ff4d6d' : '#c9184a'
  return selected ? '#0077b6' : '#1d3557'
}

function draftStrokeWidth(entity: CadEntity): number {
  const selected =
    isDraftSelected(entity.id) ||
    (isMirrorLineEntity(entity) && activeMirrorLineId.value === entity.id)
  if (isMirrorLineEntity(entity)) return selected ? 0.14 : 0.12
  return selected ? 0.12 : 0.08
}

function onDraftMouseDown(
  entityId: string,
  e: {
    evt?: MouseEvent
    cancelBubble?: boolean
    target: { getStage: () => Stage | null }
  },
) {
  if (!editMode.value || activeTool.value !== 'select') return
  if (e.evt?.button !== 0) return
  e.cancelBubble = true

  const canvas = pointerToCanvas(e)
  if (!canvas) return

  const entity = draftEntities.value.find((ent) => ent.id === entityId)
  if (!entity) return

  if (e.evt?.shiftKey) {
    store.selectDraftEntity(entityId, { additive: true })
    dragMoved.value = false
    return
  }

  if (!isDraftSelected(entityId)) {
    store.selectDraftEntity(entityId)
  }

  if (isEditableDraftPath(entity)) {
    const path = draftEntityToPath(entity)
    if (path) {
      const edgeHit = nearestDraftPathEdge(
        canvas.x,
        canvas.y,
        path.vertices,
        path.closed,
      )
      if (edgeHit.distSq <= 9) {
        if (curveDrawMode.value === 'pointPickCurve') {
          const insertHit = findDraftEdgeInsertPoint(
            canvas.x,
            canvas.y,
            path.vertices,
            path.closed,
          )
          if (insertHit) {
            const snapped = store.resolveCanvasPoint(insertHit.point.x, insertHit.point.y)
            store.pushDraftHistory()
            const vertexIndex = store.insertDraftVertexForDrag(
              entityId,
              insertHit.edgeIndex,
              snapped,
            )
            draftVertexDrag.value = { entityId, vertexIndex }
            draftHandleDrag.value = null
            draftDrag.value = null
            pieceDrag.value = null
            dragMoved.value = false
            return
          }
        }
        if (curveDrawMode.value !== 'line') {
          store.applyCurveToDraftEdge(entityId, edgeHit.edgeIndex)
          store.selectDraftEdge(entityId, edgeHit.edgeIndex)
          dragMoved.value = false
          return
        }
        const insertHit = findDraftEdgeInsertPoint(
          canvas.x,
          canvas.y,
          path.vertices,
          path.closed,
        )
        if (insertHit) {
          const snapped = store.resolveCanvasPoint(insertHit.point.x, insertHit.point.y)
          store.pushDraftHistory()
          const vertexIndex = store.insertDraftVertexForDrag(
            entityId,
            insertHit.edgeIndex,
            snapped,
          )
          draftVertexDrag.value = { entityId, vertexIndex }
          draftHandleDrag.value = null
          draftDrag.value = null
          pieceDrag.value = null
          dragMoved.value = false
          return
        }
      }
    }
  }

  if (isDraftMovable(entity)) {
    store.pushDraftHistory()
    draftDrag.value = {
      entityIds: [...selectedDraftEntityIds.value],
      lastX: canvas.x,
      lastY: canvas.y,
    }
    draftVertexDrag.value = null
    draftHandleDrag.value = null
    pieceDrag.value = null
    vertexDrag.value = null
    handleDrag.value = null
    dragMoved.value = false
  }
}

function onDraftVertexMouseDown(
  entityId: string,
  vertexIndex: number,
  e: { evt?: MouseEvent; cancelBubble?: boolean },
) {
  if (!editMode.value || activeTool.value !== 'select') return
  if (e.evt?.button !== 0) return
  e.cancelBubble = true
  store.selectDraftVertex(entityId, vertexIndex)
  store.pushDraftHistory()
  draftVertexDrag.value = { entityId, vertexIndex }
  draftHandleDrag.value = null
  draftDrag.value = null
  pieceDrag.value = null
  vertexDrag.value = null
  handleDrag.value = null
  dragMoved.value = false
}

function onDraftHandleMouseDown(
  entityId: string,
  guide: { vertexIndex: number; edgeIndex?: number; kind: 'in' | 'out' | 'quad' | 'arc' },
  e: { evt?: MouseEvent; cancelBubble?: boolean },
) {
  if (!editMode.value || activeTool.value !== 'select') return
  if (e.evt?.button !== 0) return
  e.cancelBubble = true
  store.selectDraftVertex(entityId, guide.vertexIndex)
  store.pushDraftHistory()
  draftHandleDrag.value = {
    entityId,
    vertexIndex: guide.vertexIndex,
    edgeIndex: guide.edgeIndex,
    kind: guide.kind,
  }
  draftVertexDrag.value = null
  draftDrag.value = null
  pieceDrag.value = null
  dragMoved.value = false
}

const contentBounds = computed(() => {
  if (!layoutItems.value.length) return { minX: 0, minY: 0, width: 100, height: 100 }
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const item of layoutItems.value) {
    const bb = boundingBox(item.flatPoints)
    minX = Math.min(minX, bb.minX)
    minY = Math.min(minY, bb.minY)
    maxX = Math.max(maxX, bb.maxX)
    maxY = Math.max(maxY, bb.maxY)
  }
  return { minX, minY, width: Math.max(maxX - minX, 1), height: Math.max(maxY - minY, 1) }
})

function getStage(): Stage | null {
  return stageRef.value?.getStage() ?? null
}

function pointerFromClient(clientX: number, clientY: number) {
  const stage = getStage()
  if (!stage) return null
  const rect = stage.container().getBoundingClientRect()
  const sx = clientX - rect.left
  const sy = clientY - rect.top
  return {
    x: (sx - offset.value.x) / scale.value,
    y: (sy - offset.value.y) / scale.value,
  }
}

function pointerToCanvas(e: { target: { getStage: () => Stage | null } }) {
  const stage = e.target.getStage?.()
  if (!stage) return null
  const ptr = stage.getPointerPosition()
  if (!ptr) return null
  return {
    x: (ptr.x - offset.value.x) / scale.value,
    y: (ptr.y - offset.value.y) / scale.value,
  }
}

function updateStageSize() {
  const container = viewportRef.value
  if (!container) return
  const { clientWidth, clientHeight } = container
  if (clientWidth < 1 || clientHeight < 1) return
  stageSize.value = { width: clientWidth, height: clientHeight }
}

function fitToView() {
  updateStageSize()
  const { clientWidth: cw, clientHeight: ch } = viewportRef.value ?? { clientWidth: 0, clientHeight: 0 }
  if (cw < 1 || ch < 1) return

  const { minX, minY, width, height } = contentBounds.value
  const padding = 60
  const sx = (cw - padding) / width
  const sy = (ch - padding) / height
  const s = Math.max(0.2, Math.min(sx, sy, 40))
  scale.value = s
  offset.value = {
    x: (cw - width * s) / 2 - minX * s,
    y: (ch - height * s) / 2 - minY * s,
  }
  redrawStage()
}

function redrawStage() {
  requestAnimationFrame(() => {
    const stage = getStage()
    stage?.batchDraw()
  })
}

watch([scale, offset], redrawStage, { deep: true })

watch(
  () => projectStore.activeGarmentId,
  () => requestAnimationFrame(fitToView),
)

watch(
  () => block.value?.id,
  () => requestAnimationFrame(fitToView),
)

function onWheel(e: WheelEvent) {
  e.preventDefault()
  e.stopPropagation?.()
  const container = viewportRef.value
  if (!container) return

  const rect = container.getBoundingClientRect()
  const mouseX = e.clientX - rect.left
  const mouseY = e.clientY - rect.top
  const oldScale = scale.value
  const delta = e.deltaY > 0 ? 0.9 : 1.1
  const newScale = Math.min(Math.max(oldScale * delta, 0.2), 40)

  const worldX = (mouseX - offset.value.x) / oldScale
  const worldY = (mouseY - offset.value.y) / oldScale
  scale.value = newScale
  offset.value = {
    x: mouseX - worldX * newScale,
    y: mouseY - worldY * newScale,
  }
}

function onViewportMouseDown(e: MouseEvent) {
  if (e.button !== 1) return
  e.preventDefault()
  isPanning.value = true
  panState.value = {
    startX: e.clientX,
    startY: e.clientY,
    offsetX: offset.value.x,
    offsetY: offset.value.y,
  }
}

function onWindowMouseMove(e: MouseEvent) {
  if (isPanning.value && panState.value) {
    offset.value = {
      x: panState.value.offsetX + (e.clientX - panState.value.startX),
      y: panState.value.offsetY + (e.clientY - panState.value.startY),
    }
    return
  }

  const canvas = pointerFromClient(e.clientX, e.clientY)
  if (!canvas) return

  store.updateSnapPreview(canvas.x, canvas.y)

  if (marqueeSelect.value) {
    marqueeSelect.value = { ...marqueeSelect.value, x2: canvas.x, y2: canvas.y }
    dragMoved.value = true
    return
  }

  if (shapeDraw.value) {
    shapeDraw.value = { ...shapeDraw.value, end: { x: canvas.x, y: canvas.y } }
    dragMoved.value = true
    return
  }

  if (structurePointDrag.value) {
    const { pieceId, structurePointId } = structurePointDrag.value
    const snapped = store.resolveCanvasPoint(canvas.x, canvas.y)
    store.updateStructurePoint(pieceId, structurePointId, snapped.x, snapped.y)
    dragMoved.value = true
    return
  }

  if (vertexDrag.value) {
    const { pieceId, vertexIndex } = vertexDrag.value
    const snapped = store.resolveCanvasPoint(canvas.x, canvas.y)
    if (curveDrawMode.value === 'pointPickCurve') {
      store.updatePointPickVertex(pieceId, vertexIndex, snapped.x, snapped.y)
    } else {
      store.updateVertex(pieceId, vertexIndex, snapped.x, snapped.y)
    }
    dragMoved.value = true
    return
  }

  if (draftVertexDrag.value) {
    const { entityId, vertexIndex } = draftVertexDrag.value
    store.updateSnapPreview(canvas.x, canvas.y, { draftEntityId: entityId })
    const snapped = store.resolveDraftVertexPoint(entityId, canvas.x, canvas.y)
    if (curveDrawMode.value === 'pointPickCurve') {
      store.updateDraftPointPickVertex(entityId, vertexIndex, snapped.x, snapped.y)
    } else {
      store.updateDraftVertex(entityId, vertexIndex, snapped.x, snapped.y)
    }
    dragMoved.value = true
    return
  }

  if (draftHandleDrag.value) {
    const { entityId, vertexIndex, edgeIndex, kind } = draftHandleDrag.value
    const snapped = store.resolveCanvasPoint(canvas.x, canvas.y)
    const layout = selectedDraftLayout.value
    if (kind === 'arc' && edgeIndex !== undefined && layout) {
      const from = layout.vertices[edgeIndex]!
      const to = layout.closed
        ? layout.vertices[(edgeIndex + 1) % layout.vertices.length]!
        : layout.vertices[edgeIndex + 1]
      if (to) {
        store.setDraftArcBulge(entityId, edgeIndex, bulgeFromMidpoint(from, to, snapped))
      }
    } else if (kind === 'quad') {
      store.updateDraftHandlePoint(entityId, vertexIndex, 'out', snapped.x, snapped.y)
    } else if (kind === 'in' || kind === 'out') {
      store.updateDraftHandlePoint(entityId, vertexIndex, kind, snapped.x, snapped.y)
    }
    dragMoved.value = true
    return
  }

  if (handleDrag.value) {
    const { pieceId, vertexIndex, edgeIndex, kind } = handleDrag.value
    const snapped = store.resolveCanvasPoint(canvas.x, canvas.y)
    if (kind === 'arc' && edgeIndex !== undefined) {
      const piece = piecesWithSeam.value.find((p) => p.id === pieceId)
      if (piece) {
        const from = piece.vertices[edgeIndex]!
        const to = piece.vertices[(edgeIndex + 1) % piece.vertices.length]!
        store.setArcBulge(pieceId, edgeIndex, bulgeFromMidpoint(from, to, snapped))
      }
    } else if (kind === 'quad') {
      store.updateHandlePoint(pieceId, vertexIndex, 'out', snapped.x, snapped.y)
    } else if (kind === 'in' || kind === 'out') {
      store.updateHandlePoint(pieceId, vertexIndex, kind, snapped.x, snapped.y)
    }
    dragMoved.value = true
    return
  }

  if (grainDrag.value) {
    const { pieceId } = grainDrag.value
    const item = layoutItems.value.find((p) => p.id === pieceId)
    if (item) {
      const angleDeg = grainAngleFromPoint(
        { x: item.centerX, y: item.centerY },
        canvas,
      )
      store.setGrainAngle(pieceId, angleDeg)
    }
    dragMoved.value = true
    return
  }

  if (pieceDrag.value) {
    const { pieceId, lastX, lastY } = pieceDrag.value
    const dx = canvas.x - lastX
    const dy = canvas.y - lastY
    if (Math.abs(dx) > 1e-6 || Math.abs(dy) > 1e-6) {
      store.translatePiece(pieceId, dx, dy)
      pieceDrag.value = { pieceId, lastX: canvas.x, lastY: canvas.y }
      dragMoved.value = true
    }
    return
  }

  if (draftDrag.value) {
    const { entityIds, lastX, lastY } = draftDrag.value
    const dx = canvas.x - lastX
    const dy = canvas.y - lastY
    if (Math.abs(dx) > 1e-6 || Math.abs(dy) > 1e-6) {
      store.translateDraftEntities(entityIds, dx, dy)
      draftDrag.value = { entityIds, lastX: canvas.x, lastY: canvas.y }
      dragMoved.value = true
    }
  }
}

function endDrag() {
  if (shapeDraw.value) finishShapeDraw()
  if (marqueeSelect.value) finishMarqueeSelect()
  vertexDrag.value = null
  structurePointDrag.value = null
  handleDrag.value = null
  grainDrag.value = null
  pieceDrag.value = null
  draftDrag.value = null
  draftVertexDrag.value = null
  draftHandleDrag.value = null
  store.clearOrthogonalOrigin()
  store.commitDragSession()
  store.clearSnapPreview()
}

function onWindowMouseUp(e: MouseEvent) {
  if (isPanning.value && (e.button === 1 || e.buttons === 0)) {
    isPanning.value = false
    panState.value = null
  }
  if (e.button === 0) endDrag()
}

function pieceBoxIntersectsRect(
  flatPoints: { x: number; y: number }[],
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
) {
  const bb = boundingBox(flatPoints)
  return bb.minX <= maxX && bb.maxX >= minX && bb.minY <= maxY && bb.maxY >= minY
}

function finishShapeDraw() {
  if (!shapeDraw.value) return
  const start = store.resolveCanvasPoint(shapeDraw.value.start.x, shapeDraw.value.start.y)
  const end = store.resolveCanvasPoint(shapeDraw.value.end.x, shapeDraw.value.end.y)
  shapeDraw.value = null
  store.clearOrthogonalOrigin()
  if (activeTool.value === 'line') store.addDraftLine(start, end)
  else if (activeTool.value === 'mirrorAxis') store.addMirrorLine(start, end)
  else if (activeTool.value === 'rect') store.addDraftRect(start, end)
  else if (activeTool.value === 'circle') store.addDraftCircle(start, end)
}

function finishMarqueeSelect() {
  if (!marqueeSelect.value) return
  const { x1, y1, x2, y2 } = marqueeSelect.value
  marqueeSelect.value = null
  const minX = Math.min(x1, x2)
  const maxX = Math.max(x1, x2)
  const minY = Math.min(y1, y2)
  const maxY = Math.max(y1, y2)
  if (maxX - minX > 0.3 || maxY - minY > 0.3) {
    const pieceIds = layoutItems.value
      .filter((item) => pieceBoxIntersectsRect(item.flatPoints, minX, minY, maxX, maxY))
      .map((item) => item.id)
    const draftIds = draftEntities.value
      .filter((ent) => draftBoxIntersectsRect(ent, minX, minY, maxX, maxY))
      .map((ent) => ent.id)
    store.selectAll(pieceIds, draftIds)
    dragMoved.value = true
  } else {
    const draftHit = hitTestDraftEntities(x1, y1, draftEntities.value)
    if (draftHit) store.selectDraftEntity(draftHit)
    else store.selectPiece(hitTest(x1, y1))
  }
}

function draftBoxIntersectsRect(
  entity: CadEntity,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
) {
  const bb = entityBoundingBox(entity)
  return bb.minX <= maxX && bb.maxX >= minX && bb.minY <= maxY && bb.maxY >= minY
}

function hitTest(canvasX: number, canvasY: number) {
  for (let i = layoutItems.value.length - 1; i >= 0; i--) {
    const item = layoutItems.value[i]!
    if (pointInPolygon(canvasX, canvasY, item.flatPoints)) {
      return item.id
    }
  }
  return null
}

function onStageClick(e: { target: { getStage: () => Stage | null; getType?: () => string } }) {
  if (!editMode.value || dragMoved.value) {
    dragMoved.value = false
    return
  }
  const target = e.target as { getType?: () => string }
  if (target.getType?.() !== 'Stage') return

  const canvas = pointerToCanvas(e)
  if (!canvas) return

  if (activeTool.value === 'cut') {
    const pieceId = selectedPieceId.value
    if (!pieceId) return

    if (!cutLineStart.value) {
      cutLineStart.value = { x: canvas.x, y: canvas.y }
      cutLineEnd.value = null
      return
    }

    const ok = store.splitPiece(pieceId, cutLineStart.value, { x: canvas.x, y: canvas.y })
    if (!ok) {
      cutLineStart.value = { x: canvas.x, y: canvas.y }
      cutLineEnd.value = null
    }
    return
  }
}

function onStageMouseDown(e: {
  evt?: MouseEvent
  target: { getStage: () => Stage | null; getType?: () => string }
}) {
  if (!editMode.value) return
  if (e.evt?.button !== 0) return
  const target = e.target as { getType?: () => string }
  if (target.getType?.() !== 'Stage') return

  const canvas = pointerToCanvas(e)
  if (!canvas) return

  if (isDrawTool.value) {
    store.setOrthogonalOrigin({ x: canvas.x, y: canvas.y })
    shapeDraw.value = { start: { x: canvas.x, y: canvas.y }, end: { x: canvas.x, y: canvas.y } }
    dragMoved.value = false
    return
  }

  if (activeTool.value !== 'select') return

  marqueeSelect.value = { x1: canvas.x, y1: canvas.y, x2: canvas.x, y2: canvas.y }
  dragMoved.value = false
}

function onStageMouseMove(e: { target: { getStage: () => Stage | null } }) {
  const canvas = pointerToCanvas(e)
  if (canvas && editMode.value && activeTool.value === 'select') {
    store.updateSnapPreview(canvas.x, canvas.y)
  }

  if (activeTool.value !== 'cut' || !cutLineStart.value || vertexDrag.value || pieceDrag.value) {
    if (!vertexDrag.value && !pieceDrag.value && !handleDrag.value) cutLineEnd.value = null
    return
  }
  if (!canvas) return
  cutLineEnd.value = { x: canvas.x, y: canvas.y }
}

function onPieceMouseDown(
  pieceId: string,
  e: { evt?: MouseEvent; cancelBubble?: boolean; target: { getStage: () => Stage | null } },
) {
  if (!editMode.value || activeTool.value !== 'select') return
  if (e.evt?.button !== 0) return
  e.cancelBubble = true

  const canvas = pointerToCanvas(e)
  if (!canvas) return

  const piece = piecesWithSeam.value.find((p) => p.id === pieceId)
  if (e.evt?.shiftKey) {
    store.selectPiece(pieceId, { additive: true })
  } else if (!isPieceSelected(pieceId)) {
    store.selectPiece(pieceId)
  }

  if (precisionMode.value && piece) {
    const { edgeIndex, distSq } = nearestPathEdge(canvas.x, canvas.y, piece.vertices)
    if (distSq <= 9) {
      store.selectEdge(pieceId, edgeIndex)
      dragMoved.value = false
      return
    }
  }

  if (piece && !precisionMode.value) {
    const edgeHit = nearestPathEdge(canvas.x, canvas.y, piece.vertices)
    if (edgeHit.distSq <= 9) {
      if (curveDrawMode.value === 'pointPickCurve') {
        const insertHit = findEdgeInsertPoint(canvas.x, canvas.y, piece.vertices)
        if (insertHit) {
          const snapped = store.resolveCanvasPoint(insertHit.point.x, insertHit.point.y)
          store.pushHistory()
          const vertexIndex = store.insertVertexForDrag(
            pieceId,
            insertHit.edgeIndex,
            snapped,
          )
          beginVertexDrag(pieceId, vertexIndex)
          dragMoved.value = false
          return
        }
      }
      if (curveDrawMode.value !== 'line') {
        store.applyCurveToEdge(pieceId, edgeHit.edgeIndex)
        store.selectEdge(pieceId, edgeHit.edgeIndex)
        dragMoved.value = false
        return
      }
      const insertHit = findEdgeInsertPoint(canvas.x, canvas.y, piece.vertices)
      if (insertHit) {
        const snapped = store.resolveCanvasPoint(insertHit.point.x, insertHit.point.y)
        store.pushHistory()
        const vertexIndex = store.insertVertexForDrag(
          pieceId,
          insertHit.edgeIndex,
          snapped,
        )
        beginVertexDrag(pieceId, vertexIndex)
        dragMoved.value = false
        return
      }
    }
  }

  store.pushHistory()
  pieceDrag.value = { pieceId, lastX: canvas.x, lastY: canvas.y }
  dragMoved.value = false
}

function onVertexMouseDown(
  pieceId: string,
  vertexIndex: number,
  e: { evt?: MouseEvent; cancelBubble?: boolean },
) {
  if (!editMode.value || activeTool.value !== 'select') return
  if (e.evt?.button !== 0) return
  e.cancelBubble = true
  store.selectVertex(pieceId, vertexIndex)
  store.pushHistory()
  beginVertexDrag(pieceId, vertexIndex)
  dragMoved.value = false
}

function onGrainHandleMouseDown(
  pieceId: string,
  e: { evt?: MouseEvent; cancelBubble?: boolean },
) {
  if (!editMode.value || activeTool.value !== 'select' || !showGrainLine.value) return
  if (e.evt?.button !== 0) return
  e.cancelBubble = true
  store.selectPiece(pieceId)
  store.pushHistory()
  grainDrag.value = { pieceId }
  vertexDrag.value = null
  handleDrag.value = null
  pieceDrag.value = null
  dragMoved.value = false
}

function onHandleMouseDown(
  pieceId: string,
  guide: { vertexIndex: number; edgeIndex?: number; kind: 'in' | 'out' | 'quad' | 'arc' },
  e: { evt?: MouseEvent; cancelBubble?: boolean },
) {
  if (!editMode.value || activeTool.value !== 'select') return
  if (e.evt?.button !== 0) return
  e.cancelBubble = true
  store.selectVertex(pieceId, guide.vertexIndex)
  store.pushHistory()
  handleDrag.value = {
    pieceId,
    vertexIndex: guide.vertexIndex,
    edgeIndex: guide.edgeIndex,
    kind: guide.kind,
  }
  vertexDrag.value = null
  pieceDrag.value = null
  dragMoved.value = false
}

function onPieceDblClick(
  pieceId: string,
  e: { target: { getStage: () => Stage | null } },
) {
  if (!editMode.value || activeTool.value !== 'select') return
  const canvas = pointerToCanvas(e)
  if (!canvas) return
  const piece = piecesWithSeam.value.find((p) => p.id === pieceId)
  if (!piece) return

  const { edgeIndex, distSq } = nearestPathEdge(canvas.x, canvas.y, piece.vertices)
  if (distSq > 9) return
  store.applyCurveToEdge(pieceId, edgeIndex, { toggle: true })
  store.selectEdge(pieceId, edgeIndex)
}

function onKeyDown(e: KeyboardEvent) {
  const target = e.target as HTMLElement
  if (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA') {
    return
  }

  const mod = e.ctrlKey || e.metaKey
  if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) {
    e.preventDefault()
    store.undo()
    return
  }
  if (mod && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) {
    e.preventDefault()
    store.redo()
    return
  }

  if (e.key === 'Delete' || e.key === 'Backspace') {
    e.preventDefault()
    store.deleteSelection()
  }
  if (e.key === 'Escape') {
    marqueeSelect.value = null
    shapeDraw.value = null
    cutLineStart.value = null
    cutLineEnd.value = null
    endDrag()
  }
}

let resizeObserver: ResizeObserver | null = null

onMounted(() => {
  requestAnimationFrame(fitToView)
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('mousemove', onWindowMouseMove)
  window.addEventListener('mouseup', onWindowMouseUp)

  const container = viewportRef.value
  if (container && typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => updateStageSize())
    resizeObserver.observe(container)
  }
})
onUnmounted(() => {
  if (conversionNoticeTimer) clearTimeout(conversionNoticeTimer)
  resizeObserver?.disconnect()
  window.removeEventListener('keydown', onKeyDown)
  window.removeEventListener('mousemove', onWindowMouseMove)
  window.removeEventListener('mouseup', onWindowMouseUp)
})
</script>

<template>
  <div class="canvas-wrap">
    <div class="canvas-header">
      <div class="toolbar">
        <template v-if="editMode">
          <select
            class="curve-select"
            :value="curveDrawMode"
            @change="store.setCurveDrawMode(($event.target as HTMLSelectElement).value as typeof curveDrawMode)"
          >
            <option v-for="opt in CURVE_DRAW_MODE_OPTIONS" :key="opt.id" :value="opt.id">
              {{ opt.label }}
            </option>
          </select>
          <button
            class="tool-btn"
            :class="{ active: activeTool === 'select' }"
            @click="store.setTool('select')"
          >
            选择
          </button>
          <input
            v-model="convertPieceName"
            class="convert-name-input"
            type="text"
            maxlength="40"
            placeholder="裁片名称"
            title="转为裁片时使用的名称；单个图形用完整名称，多个图形作为前缀"
            :disabled="!canConvertDrafts"
          />
          <button
            class="tool-btn"
            :disabled="!canConvertDrafts"
            title="将选中的矩形/圆形转为裁片；多条连接好的线段可一起选中转换"
            @click="onConvertDraftsToPieces"
          >
            转为裁片
          </button>
          <button
            class="tool-btn"
            :disabled="!canMirrorPieces"
            title="沿对称轴或裁片中线镜像；先选中一条红色对称轴可自定义轴向"
            @click="onMirrorPieces"
          >
            镜像
          </button>
          <button
            class="tool-btn"
            :class="{ active: activeTool === 'mirrorAxis' }"
            title="绘制对称轴（AAMA L6），选中后与裁片一起镜像"
            @click="store.setTool('mirrorAxis')"
          >
            对称轴
          </button>
          <button
            class="tool-btn"
            :class="{ active: activeTool === 'line' }"
            @click="store.setTool('line')"
          >
            直线
          </button>
          <button
            class="tool-btn"
            :class="{ active: activeTool === 'rect' }"
            @click="store.setTool('rect')"
          >
            矩形
          </button>
          <button
            class="tool-btn"
            :class="{ active: activeTool === 'circle' }"
            @click="store.setTool('circle')"
          >
            圆形
          </button>
          <button
            class="tool-btn"
            :class="{ active: activeTool === 'cut' }"
            @click="store.setTool('cut')"
          >
            剪裁
          </button>
          <button class="tool-btn ghost" :disabled="!store.canUndo" @click="store.undo">撤回</button>
          <button class="tool-btn ghost" :disabled="!store.canRedo" @click="store.redo">重做</button>
          <button class="tool-btn ghost" @click="() => store.syncFromGenerated()">重置版型</button>
        </template>
        <button
          class="tool-btn"
          :class="{ active: showGrainLine }"
          @click="showGrainLine = !showGrainLine"
        >
          布纹
        </button>
        <button
          class="tool-btn"
          :class="{ active: snapEnabled }"
          @click="store.toggleSnapEnabled()"
        >
          捕捉
        </button>
        <button
          class="tool-btn"
          :class="{ active: precisionMode }"
          @click="store.togglePrecisionMode()"
        >
          精度尺寸
        </button>
        <button class="fit-btn" @click="fitToView">适应窗口</button>
      </div>
    </div>

    <div
      ref="viewportRef"
      class="canvas-viewport"
      :class="{ panning: isPanning, dragging: vertexDrag || handleDrag || pieceDrag || grainDrag || marqueeSelect || shapeDraw || draftDrag || draftVertexDrag || draftHandleDrag }"
      @mousedown="onViewportMouseDown"
      @wheel="onWheel"
      @contextmenu.prevent
    >
      <div v-if="showGrid" class="ruler-overlay" aria-hidden="true">
        <div class="ruler-corner" />
        <div class="ruler-h">
          <span
            v-for="(tick, i) in rulerTicksH"
            :key="`rh-${i}`"
            class="ruler-tick-h"
            :style="{ left: `${tick.pos}px` }"
          >
            {{ tick.label }}
          </span>
        </div>
        <div class="ruler-v">
          <span
            v-for="(tick, i) in rulerTicksV"
            :key="`rv-${i}`"
            class="ruler-tick-v"
            :style="{ top: `${tick.pos}px` }"
          >
            {{ tick.label }}
          </span>
        </div>
      </div>
      <v-stage
        ref="stageRef"
        :config="stageConfig"
        @click="onStageClick"
        @mousedown="onStageMouseDown"
        @mousemove="onStageMouseMove"
      >
        <v-layer :config="{ clearBeforeDraw: true }">
          <v-group :config="viewportGroupConfig">
            <template v-if="showGrid">
              <v-line
                v-for="(line, i) in gridLines"
                :key="`grid-${i}`"
                :config="{
                  points: line.points,
                  ...gridLineStyle(line.major),
                  listening: false,
                }"
              />
            </template>
            <template v-for="item in layoutItems" :key="item.id">
              <v-path
                v-if="showCutLine && item.seamPathData"
                :config="{
                  data: item.seamPathData,
                  fill: item.color + (isPieceSelected(item.id) ? '55' : '33'),
                  stroke: item.invalid ? '#ef4444' : item.color,
                  strokeWidth: (isPieceSelected(item.id) ? 2 : 1.5) / scale,
                  fillRule: 'evenodd',
                }"
                @mousedown="onPieceMouseDown(item.id, $event)"
                @dblclick="onPieceDblClick(item.id, $event)"
                @click.stop
              />
              <v-path
                v-else-if="showNetLine || item.invalid"
                :config="{
                  data: item.pathData,
                  fill: item.color + (isPieceSelected(item.id) ? '55' : '33'),
                  stroke: item.invalid ? '#ef4444' : '#1a1a18',
                  strokeWidth: (isPieceSelected(item.id) ? 2 : 1.5) / scale,
                  dash: [4 / scale, 3 / scale],
                  fillRule: 'evenodd',
                }"
                @mousedown="onPieceMouseDown(item.id, $event)"
                @dblclick="onPieceDblClick(item.id, $event)"
                @click.stop
              />
              <v-path
                v-if="showNetLine && showCutLine"
                :config="{
                  data: item.pathData,
                  stroke: '#1a1a18',
                  strokeWidth: 0.8 / scale,
                  dash: [4 / scale, 3 / scale],
                  listening: false,
                }"
              />
              <v-line
                v-if="showGrainLine"
                :config="{
                  points: [item.grainX1, item.grainY1, item.grainX2, item.grainY2],
                  stroke: '#e63946',
                  strokeWidth: (isPieceSelected(item.id) ? 2 : 1.2) / scale,
                  listening: false,
                }"
              />
              <v-text
                :config="{
                  x: item.labelX - 20,
                  y: item.labelY - 6,
                  text: item.invalid ? `⚠ ${item.name}` : item.hasWarning ? `! ${item.name}` : item.name,
                  fontSize: labelHeightCm,
                  fill: item.invalid ? '#ef4444' : item.hasWarning ? '#b45309' : '#1a1a18',
                  fontStyle: '600',
                  listening: false,
                }"
              />
            </template>
          </v-group>
        </v-layer>

        <!-- 编辑 overlay：纯 UI，不参与裁片几何 / CadEngine 计算 -->
        <v-layer>
          <v-group :config="viewportGroupConfig">
            <template v-for="ent in draftEntities" :key="ent.id">
              <v-path
                v-if="draftPathData(ent)"
                :config="{
                  data: draftPathData(ent),
                  stroke: draftStroke(ent),
                  strokeWidth: draftStrokeWidth(ent),
                  lineCap: 'round',
                  lineJoin: 'round',
                  fill: 'transparent',
                }"
                @mousedown="onDraftMouseDown(ent.id, $event)"
              />
              <v-circle
                v-else-if="ent.type === 'circle'"
                :config="{
                  x: ent.center.x,
                  y: ent.center.y,
                  radius: ent.radius,
                  stroke: draftStroke(ent),
                  strokeWidth: draftStrokeWidth(ent),
                  fill: 'transparent',
                }"
                @mousedown="onDraftMouseDown(ent.id, $event)"
              />
            </template>

            <template v-if="editMode && activeTool === 'select' && selectedDraftLayout">
              <v-line
                v-if="selectedDraftEdgePoints"
                :config="{
                  points: selectedDraftEdgePoints,
                  stroke: '#e76f51',
                  strokeWidth: EDIT_HANDLE_CM.edgeHighlight,
                  lineCap: 'round',
                  lineJoin: 'round',
                  listening: false,
                }"
              />
              <template
                v-for="guide in selectedDraftHandleGuides"
                :key="`draft-${guide.vertexIndex}-${guide.kind}`"
              >
                <v-line
                  v-if="guide.kind !== 'arc'"
                  :config="{
                    points: [guide.anchorX, guide.anchorY, guide.handleX, guide.handleY],
                    stroke: guide.kind === 'quad' ? '#e9c46a' : '#457b9d',
                    strokeWidth: EDIT_HANDLE_CM.stroke,
                    dash: [EDIT_HANDLE_CM.stroke * 2, EDIT_HANDLE_CM.stroke * 2],
                    listening: false,
                  }"
                />
                <v-circle
                  :config="{
                    x: guide.handleX,
                    y: guide.handleY,
                    radius: EDIT_HANDLE_CM.control,
                    fill: guide.kind === 'arc' ? '#f4a261' : guide.kind === 'quad' ? '#ffe08a' : '#a8dadc',
                    stroke: guide.kind === 'arc' ? '#e76f51' : '#1d3557',
                    strokeWidth: EDIT_HANDLE_CM.stroke,
                  }"
                  @mousedown="onDraftHandleMouseDown(selectedDraftLayout.id, guide, $event)"
                />
              </template>
              <v-circle
                v-for="(v, vi) in selectedDraftLayout.vertices"
                :key="`draft-v-${selectedDraftLayout.id}-${vi}`"
                :config="{
                  x: v.x,
                  y: v.y,
                  radius:
                    selectedDraftVertexIndex === vi
                      ? EDIT_HANDLE_CM.vertexSelected
                      : EDIT_HANDLE_CM.vertex,
                  fill: selectedDraftVertexIndex === vi ? '#e63946' : '#ffffff',
                  stroke: '#1d3557',
                  strokeWidth: EDIT_HANDLE_CM.stroke,
                }"
                @mousedown="onDraftVertexMouseDown(selectedDraftLayout.id, vi, $event)"
              />
            </template>

            <template v-if="editMode && activeTool === 'select' && selectedLayout">
              <v-line
                v-if="selectedEdgePoints"
                :config="{
                  points: selectedEdgePoints,
                  stroke: '#e76f51',
                  strokeWidth: EDIT_HANDLE_CM.edgeHighlight,
                  lineCap: 'round',
                  lineJoin: 'round',
                  listening: false,
                }"
              />
              <template v-for="guide in selectedHandleGuides" :key="`${guide.vertexIndex}-${guide.kind}`">
                <v-line
                  v-if="guide.kind !== 'arc'"
                  :config="{
                    points: [guide.anchorX, guide.anchorY, guide.handleX, guide.handleY],
                    stroke: guide.kind === 'quad' ? '#e9c46a' : '#457b9d',
                    strokeWidth: EDIT_HANDLE_CM.stroke,
                    dash: [EDIT_HANDLE_CM.stroke * 2, EDIT_HANDLE_CM.stroke * 2],
                    listening: false,
                  }"
                />
                <v-circle
                  :config="{
                    x: guide.handleX,
                    y: guide.handleY,
                    radius: EDIT_HANDLE_CM.control,
                    fill: guide.kind === 'arc' ? '#f4a261' : guide.kind === 'quad' ? '#ffe08a' : '#a8dadc',
                    stroke: guide.kind === 'arc' ? '#e76f51' : '#1d3557',
                    strokeWidth: EDIT_HANDLE_CM.stroke,
                  }"
                  @mousedown="onHandleMouseDown(selectedLayout.id, guide, $event)"
                />
              </template>

              <v-circle
                v-for="(v, vi) in selectedLayout.vertices"
                :key="`a-${selectedLayout.id}-${vi}`"
                :config="{
                  x: v.x,
                  y: v.y,
                  radius:
                    selectedVertexIndex === vi
                      ? EDIT_HANDLE_CM.vertexSelected
                      : EDIT_HANDLE_CM.vertex,
                  fill: selectedVertexIndex === vi ? '#e63946' : '#ffffff',
                  stroke: '#2d6a4f',
                  strokeWidth: EDIT_HANDLE_CM.stroke,
                }"
                @mousedown="onVertexMouseDown(selectedLayout.id, vi, $event)"
              />

              <v-circle
                v-if="showGrainLine"
                :config="{
                  x: selectedLayout.grainX2,
                  y: selectedLayout.grainY2,
                  radius: EDIT_HANDLE_CM.grain,
                  fill: '#ffb4a2',
                  stroke: '#e63946',
                  strokeWidth: EDIT_HANDLE_CM.stroke,
                }"
                @mousedown="onGrainHandleMouseDown(selectedLayout.id, $event)"
              />

              <template v-if="selectedStructurePoints.length">
                <v-text
                  v-for="sp in selectedStructurePoints"
                  :key="`sp-label-${selectedLayout.id}-${sp.id}`"
                  :config="{
                    x: sp.x,
                    y: sp.y + 0.62,
                    text: sp.label,
                    fontSize: 0.42,
                    fill: sp.locked ? '#6c757d' : '#5a189a',
                    align: 'center',
                    offsetX: sp.label.length * 0.21,
                    listening: false,
                  }"
                />
                <v-regular-polygon
                  v-for="sp in selectedStructurePoints"
                  :key="`sp-${selectedLayout.id}-${sp.id}`"
                  :config="{
                    x: sp.x,
                    y: sp.y,
                    sides: 4,
                    radius:
                      selectedStructurePointId === sp.id
                        ? EDIT_HANDLE_CM.vertexSelected * 1.5
                        : EDIT_HANDLE_CM.vertex * 1.35,
                    rotation: 45,
                    fill:
                      selectedStructurePointId === sp.id
                        ? '#e63946'
                        : sp.locked
                          ? '#adb5bd'
                          : '#c77dff',
                    stroke: sp.locked ? '#495057' : '#5a189a',
                    strokeWidth: EDIT_HANDLE_CM.stroke * 1.2,
                  }"
                  @mousedown="onStructurePointMouseDown(selectedLayout.id, sp.id, sp.locked, $event)"
                />
              </template>
            </template>

            <v-rect
              v-if="marqueeRect"
              :config="{
                x: marqueeRect.x,
                y: marqueeRect.y,
                width: marqueeRect.width,
                height: marqueeRect.height,
                stroke: '#0077b6',
                strokeWidth: EDIT_HANDLE_CM.stroke,
                dash: [EDIT_HANDLE_CM.stroke * 2, EDIT_HANDLE_CM.stroke * 2],
                fill: '#0077b622',
                listening: false,
              }"
            />

            <template v-if="precisionMode">
              <v-text
                v-for="label in precisionLabels"
                :key="`${label.pieceId}-${label.key}`"
                :config="{
                  x: label.x,
                  y: label.y,
                  text: label.text,
                  fontSize: 9 / scale,
                  fill: label.kind === 'edge' ? '#1d3557' : '#9d0208',
                  fontStyle: label.kind === 'vertex' ? '700' : '500',
                  fontFamily: 'Consolas, monospace',
                  listening: false,
                }"
              />
            </template>

            <v-line
              v-if="cutPreviewLine"
              :config="{
                points: cutPreviewLine,
                stroke: '#e63946',
                strokeWidth: 2 / scale,
                dash: [6 / scale, 4 / scale],
                listening: false,
              }"
            />

            <v-line
              v-if="shapePreview?.kind === 'line' || shapePreview?.kind === 'rect'"
              :config="{
                points: shapePreview.points,
                stroke: shapePreview.stroke ?? '#457b9d',
                strokeWidth: 0.1,
                dash: [0.15, 0.12],
                closed: shapePreview.kind === 'rect',
                listening: false,
              }"
            />
            <v-circle
              v-if="shapePreview?.kind === 'circle'"
              :config="{
                x: shapePreview.cx,
                y: shapePreview.cy,
                radius: shapePreview.r,
                stroke: '#457b9d',
                strokeWidth: 0.1,
                dash: [0.15, 0.12],
                fill: 'transparent',
                listening: false,
              }"
            />

            <template v-if="activeSnap && snapEnabled">
              <v-circle
                :config="{
                  x: activeSnap.point.x,
                  y: activeSnap.point.y,
                  radius: EDIT_HANDLE_CM.snap,
                  stroke: '#0077b6',
                  strokeWidth: EDIT_HANDLE_CM.stroke,
                  fill: '#0077b633',
                  listening: false,
                }"
              />
              <v-line
                :config="{
                  points: [
                    activeSnap.point.x - EDIT_HANDLE_CM.snap * 1.6,
                    activeSnap.point.y,
                    activeSnap.point.x + EDIT_HANDLE_CM.snap * 1.6,
                    activeSnap.point.y,
                    activeSnap.point.x,
                    activeSnap.point.y - EDIT_HANDLE_CM.snap * 1.6,
                    activeSnap.point.x,
                    activeSnap.point.y + EDIT_HANDLE_CM.snap * 1.6,
                  ],
                  stroke: '#0077b6',
                  strokeWidth: EDIT_HANDLE_CM.stroke,
                  listening: false,
                }"
              />
            </template>
          </v-group>
        </v-layer>
      </v-stage>
    </div>
  </div>
</template>

<style scoped>
.canvas-wrap {
  flex: 1;
  display: flex;
  flex-direction: column;
  background: #eeede8;
  border-radius: var(--radius);
  border: 1px solid var(--border);
  overflow: hidden;
  min-height: 0;
}

.canvas-header {
  display: flex;
  align-items: center;
  padding: 12px 16px;
  background: var(--surface);
  border-bottom: 1px solid var(--border);
  gap: 12px;
}

.title {
  font-size: 15px;
  font-weight: 600;
  display: flex;
  align-items: center;
  gap: 8px;
}

.garment-tag {
  font-size: 11px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--accent-light);
  color: var(--accent);
}

.subtitle {
  font-size: 12px;
  color: var(--text-muted);
  margin-top: 2px;
}

.conversion-notice {
  color: var(--accent);
  font-weight: 500;
}

.toolbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  flex: 1;
}

.tool-btn {
  padding: 6px 12px;
  border: 1px solid var(--border);
  border-radius: 6px;
  font-size: 12px;
  font-weight: 500;
  background: var(--surface);
  color: var(--text);
}

.tool-btn:hover {
  border-color: var(--accent);
}

.tool-btn.active {
  border-color: var(--accent);
  background: var(--accent-light);
  color: var(--accent);
}

.tool-btn.ghost {
  color: var(--text-muted);
}

.tool-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.curve-select {
  padding: 6px 8px;
  border: 1px solid var(--border);
  border-radius: 6px;
  font-size: 12px;
  background: var(--surface);
  color: var(--text);
  max-width: 120px;
}

.convert-name-input {
  width: 88px;
  padding: 6px 8px;
  border: 1px solid var(--border);
  border-radius: 6px;
  font-size: 12px;
  background: var(--surface);
  color: var(--text);
}

.convert-name-input:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.convert-name-input:focus {
  outline: none;
  border-color: var(--accent);
}

.fit-btn {
  padding: 6px 12px;
  background: var(--accent);
  color: white;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 500;
}

.fit-btn:hover {
  opacity: 0.9;
}

.canvas-viewport {
  flex: 1;
  min-height: 0;
  position: relative;
  overflow: hidden;
  cursor: default;
  touch-action: none;
}

.canvas-viewport :deep(canvas) {
  display: block;
}

.canvas-viewport.panning {
  cursor: grabbing;
}

.canvas-viewport.dragging {
  cursor: crosshair;
}

.ruler-overlay {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 2;
  --ruler-v-size: 36px;
  --ruler-h-size: 24px;
}

.ruler-corner {
  position: absolute;
  top: 0;
  left: 0;
  width: var(--ruler-v-size);
  height: var(--ruler-h-size);
  background: var(--surface);
  border-right: 1px solid var(--border);
  border-bottom: 1px solid var(--border);
  z-index: 1;
}

.ruler-h {
  position: absolute;
  top: 0;
  left: var(--ruler-v-size);
  right: 0;
  height: var(--ruler-h-size);
  background: var(--surface);
  border-bottom: 1px solid var(--border);
  overflow: hidden;
  z-index: 1;
}

.ruler-v {
  position: absolute;
  top: var(--ruler-h-size);
  left: 0;
  bottom: 0;
  width: var(--ruler-v-size);
  background: var(--surface);
  border-right: 1px solid var(--border);
  overflow: hidden;
  z-index: 1;
}

.ruler-tick-h {
  position: absolute;
  top: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  height: 100%;
  padding-bottom: 3px;
  transform: translateX(-50%);
  font-size: 10px;
  line-height: 1;
  color: var(--text-muted);
  white-space: nowrap;
  pointer-events: none;
}

.ruler-tick-v {
  position: absolute;
  left: 0;
  right: 0;
  transform: translateY(-50%);
  padding-right: 4px;
  font-size: 10px;
  line-height: 1;
  color: var(--text-muted);
  white-space: nowrap;
  text-align: right;
  pointer-events: none;
}
</style>
