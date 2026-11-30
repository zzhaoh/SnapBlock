<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import {
  CURVE_MODE_OPTIONS,
  getEdgeMetrics,
  getVertexMetrics,
  type CurveMode,
} from '@snapblock/core'
import { usePatternStore } from '@/stores/pattern'

const store = usePatternStore()
const {
  precisionMode,
  selectedPieceId,
  selectedVertexIndex,
  selectedEdgeIndex,
  selectedStructurePointId,
  piecesWithSeam,
} = storeToRefs(store)

const selectedPiece = computed(() =>
  piecesWithSeam.value.find((piece) => piece.id === selectedPieceId.value) ?? null,
)

const selectedEdgeMode = computed<CurveMode | null>(() => {
  if (!selectedPiece.value || selectedEdgeIndex.value === null) return null
  return getEdgeMetrics(selectedPiece.value.vertices, selectedEdgeIndex.value).mode
})

const vertexX = ref('')
const vertexY = ref('')
const vertexAngle = ref('')
const edgeLength = ref('')
const arcRadius = ref('')
const arcAngle = ref('')
const grainAngle = ref('')

const spX = ref('')
const spY = ref('')

const selectedStructurePoint = computed(() => {
  if (!selectedPiece.value || !selectedStructurePointId.value) return null
  return (
    selectedPiece.value.structurePoints?.find((sp) => sp.id === selectedStructurePointId.value) ??
    null
  )
})

function syncFromSelection() {
  const piece = selectedPiece.value
  if (!piece) {
    vertexX.value = ''
    vertexY.value = ''
    vertexAngle.value = ''
    edgeLength.value = ''
    arcRadius.value = ''
    arcAngle.value = ''
    grainAngle.value = ''
    spX.value = ''
    spY.value = ''
    return
  }

  grainAngle.value = (piece.grainAngle ?? 0).toFixed(1)

  if (selectedStructurePoint.value) {
    spX.value = selectedStructurePoint.value.x.toFixed(2)
    spY.value = selectedStructurePoint.value.y.toFixed(2)
  } else {
    spX.value = ''
    spY.value = ''
  }

  if (selectedVertexIndex.value !== null) {
    const v = piece.vertices[selectedVertexIndex.value]!
    const metrics = getVertexMetrics(piece.vertices, selectedVertexIndex.value)
    vertexX.value = v.x.toFixed(2)
    vertexY.value = v.y.toFixed(2)
    vertexAngle.value = metrics.interiorAngleDeg.toFixed(1)
  } else {
    vertexX.value = ''
    vertexY.value = ''
    vertexAngle.value = ''
  }

  if (selectedEdgeIndex.value !== null && selectedEdgeIndex.value < piece.vertices.length) {
    const metrics = getEdgeMetrics(piece.vertices, selectedEdgeIndex.value)
    edgeLength.value = metrics.length.toFixed(2)
    arcRadius.value = metrics.radius !== undefined ? metrics.radius.toFixed(2) : ''
    arcAngle.value =
      metrics.arcAngleDeg !== undefined ? metrics.arcAngleDeg.toFixed(1) : ''
  } else {
    edgeLength.value = ''
    arcRadius.value = ''
    arcAngle.value = ''
  }
}

watch(
  [selectedPieceId, selectedVertexIndex, selectedEdgeIndex, selectedStructurePointId, precisionMode],
  syncFromSelection,
  { immediate: true },
)

function applyStructurePointCoords() {
  const pieceId = selectedPieceId.value
  const spId = selectedStructurePointId.value
  const x = Number(spX.value)
  const y = Number(spY.value)
  if (!pieceId || !spId || !Number.isFinite(x) || !Number.isFinite(y)) return
  store.setStructurePointCoords(pieceId, spId, x, y)
  syncFromSelection()
}

function applyVertexCoords() {
  const x = Number(vertexX.value)
  const y = Number(vertexY.value)
  if (!Number.isFinite(x) || !Number.isFinite(y)) return
  store.setSelectedVertexCoords(x, y)
  syncFromSelection()
}

function applyVertexAngle() {
  const angle = Number(vertexAngle.value)
  if (!Number.isFinite(angle) || angle <= 0 || angle >= 360) return
  store.setSelectedVertexAngle(angle)
  syncFromSelection()
}

function applyEdgeLength() {
  const length = Number(edgeLength.value)
  if (!Number.isFinite(length) || length <= 0) return
  store.setSelectedEdgeLength(length)
  syncFromSelection()
}

function applyGrainAngle() {
  const pieceId = selectedPieceId.value
  const angle = Number(grainAngle.value)
  if (!pieceId || !Number.isFinite(angle)) return
  store.mutateGrainAngle(pieceId, angle)
  syncFromSelection()
}

function applyArcRadius() {
  const radius = Number(arcRadius.value)
  if (!Number.isFinite(radius) || radius <= 0) return
  store.setSelectedArcRadius(radius)
  syncFromSelection()
}

function applyArcAngle() {
  const angle = Number(arcAngle.value)
  if (!Number.isFinite(angle) || angle <= 0 || angle >= 360) return
  store.setSelectedArcAngle(angle)
  syncFromSelection()
}

function onEnter(e: KeyboardEvent, apply: () => void) {
  if (e.key === 'Enter') {
    e.preventDefault()
    apply()
  }
}

const edgeModeLabel = computed(() => {
  const mode = selectedEdgeMode.value
  if (!mode) return ''
  return CURVE_MODE_OPTIONS.find((opt) => opt.id === mode)?.label ?? mode
})
</script>

<template>
  <section v-if="precisionMode" class="panel">
    <h2 class="panel-title">精度编辑</h2>
    <p class="panel-desc">选中顶点或边，输入数值后回车应用。按住 Alt 点击边只选中该边。</p>

    <div v-if="!selectedPiece" class="hint">请先在画布上选择裁片</div>

    <template v-else>
      <div class="piece-name">{{ selectedPiece.name }}</div>

      <div class="section">
        <div class="section-label">布纹线</div>
        <div class="field-row">
          <label class="field-label">角度 (°)</label>
          <input
            v-model="grainAngle"
            type="number"
            min="0"
            max="359.9"
            step="0.1"
            @keydown="onEnter($event, applyGrainAngle)"
            @change="applyGrainAngle"
          />
        </div>
        <p class="hint inline-hint">也可拖动裁片红线末端的圆点旋转</p>
      </div>

      <div v-if="selectedStructurePoint" class="section">
        <div class="section-label">
          结构点 · {{ selectedStructurePoint.label }}
          <span v-if="selectedStructurePoint.locked" class="mode-tag locked">已锁定</span>
        </div>
        <div class="field-row">
          <label class="field-label">X (cm)</label>
          <input
            v-model="spX"
            type="number"
            step="0.1"
            :disabled="selectedStructurePoint.locked"
            @keydown="onEnter($event, applyStructurePointCoords)"
            @change="applyStructurePointCoords"
          />
        </div>
        <div class="field-row">
          <label class="field-label">Y (cm)</label>
          <input
            v-model="spY"
            type="number"
            step="0.1"
            :disabled="selectedStructurePoint.locked"
            @keydown="onEnter($event, applyStructurePointCoords)"
            @change="applyStructurePointCoords"
          />
        </div>
      </div>

      <div v-if="selectedVertexIndex !== null && !selectedStructurePointId" class="section">
        <div class="section-label">顶点 #{{ selectedVertexIndex + 1 }}</div>
        <div class="field-row">
          <label class="field-label">X (cm)</label>
          <input
            v-model="vertexX"
            type="number"
            step="0.1"
            @keydown="onEnter($event, applyVertexCoords)"
            @change="applyVertexCoords"
          />
        </div>
        <div class="field-row">
          <label class="field-label">Y (cm)</label>
          <input
            v-model="vertexY"
            type="number"
            step="0.1"
            @keydown="onEnter($event, applyVertexCoords)"
            @change="applyVertexCoords"
          />
        </div>
        <div class="field-row">
          <label class="field-label">内角 (°)</label>
          <input
            v-model="vertexAngle"
            type="number"
            min="1"
            max="359"
            step="0.1"
            @keydown="onEnter($event, applyVertexAngle)"
            @change="applyVertexAngle"
          />
        </div>
      </div>

      <div v-if="selectedEdgeIndex !== null" class="section">
        <div class="section-label">
          边 #{{ selectedEdgeIndex + 1 }}
          <span v-if="edgeModeLabel" class="mode-tag">{{ edgeModeLabel }}</span>
        </div>
        <div class="field-row">
          <label class="field-label">边长 (cm)</label>
          <input
            v-model="edgeLength"
            type="number"
            min="0.1"
            step="0.1"
            @keydown="onEnter($event, applyEdgeLength)"
            @change="applyEdgeLength"
          />
        </div>
        <button type="button" class="edge-mirror" @click="store.mirrorSelectedPieces()">
          以此边为轴对称复制
        </button>
        <p class="hint">沿这条边两端点的连线复制整片，原片保留。</p>
        <template v-if="selectedEdgeMode === 'arc'">
          <div class="field-row">
            <label class="field-label">半径 R (cm)</label>
            <input
              v-model="arcRadius"
              type="number"
              min="0.1"
              step="0.1"
              @keydown="onEnter($event, applyArcRadius)"
              @change="applyArcRadius"
            />
          </div>
          <div class="field-row">
            <label class="field-label">圆心角 (°)</label>
            <input
              v-model="arcAngle"
              type="number"
              min="1"
              max="359"
              step="0.1"
              @keydown="onEnter($event, applyArcAngle)"
              @change="applyArcAngle"
            />
          </div>
        </template>
      </div>

      <div
        v-if="selectedVertexIndex === null && selectedEdgeIndex === null && !selectedStructurePointId"
        class="hint"
      >
        点击顶点编辑坐标/夹角，点击边编辑边长/弧参数
      </div>
    </template>
  </section>
</template>

<style scoped>
.panel-title {
  font-size: 15px;
  font-weight: 600;
  margin-bottom: 4px;
}

.panel-desc {
  font-size: 12px;
  color: var(--text-muted);
  margin-bottom: 16px;
}

.piece-name {
  font-size: 13px;
  font-weight: 600;
  color: var(--accent);
  margin-bottom: 12px;
}

.section {
  margin-bottom: 16px;
}

.section-label {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 11px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--text-muted);
  margin-bottom: 8px;
}

.mode-tag {
  font-size: 10px;
  font-weight: 500;
  text-transform: none;
  letter-spacing: 0;
  padding: 2px 6px;
  border-radius: 999px;
  background: rgba(45, 106, 79, 0.12);
  color: var(--accent);
}

.mode-tag.locked {
  background: rgba(108, 117, 125, 0.15);
  color: #495057;
}

.field-row {
  margin-bottom: 10px;
}

.field-label {
  display: block;
  font-size: 12px;
  font-weight: 500;
  margin-bottom: 4px;
}

.edge-mirror {
  width: 100%;
  margin: 4px 0 8px;
  padding: 6px 10px;
  border: 1px solid var(--accent);
  border-radius: 8px;
  background: rgba(45, 106, 79, 0.08);
  color: var(--accent);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.hint {
  font-size: 12px;
  color: var(--text-muted);
  line-height: 1.5;
}

.inline-hint {
  margin-top: -4px;
  margin-bottom: 0;
}
</style>
