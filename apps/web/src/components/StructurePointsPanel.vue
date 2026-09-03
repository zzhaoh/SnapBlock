<script setup lang="ts">
import { computed, ref } from 'vue'
import { storeToRefs } from 'pinia'
import { usePatternStore } from '@/stores/pattern'

const store = usePatternStore()
const {
  selectedPieceId,
  selectedVertexIndex,
  selectedStructurePointId,
  piecesWithSeam,
} = storeToRefs(store)

const promoteLabel = ref('')

const selectedPiece = computed(() =>
  piecesWithSeam.value.find((piece) => piece.id === selectedPieceId.value) ?? null,
)

const structurePoints = computed(() => selectedPiece.value?.structurePoints ?? [])

const selectedStructurePoint = computed(() =>
  structurePoints.value.find((sp) => sp.id === selectedStructurePointId.value) ?? null,
)

const selectedVertex = computed(() => {
  if (!selectedPiece.value || selectedVertexIndex.value === null) return null
  return selectedPiece.value.vertices[selectedVertexIndex.value] ?? null
})

const canPromoteVertex = computed(() => {
  if (!selectedPieceId.value || selectedVertexIndex.value === null) return false
  return !selectedVertex.value?.structurePointId
})

function selectPoint(id: string) {
  if (!selectedPieceId.value) return
  store.selectStructurePoint(selectedPieceId.value, id)
}

function toggleLock(id: string) {
  if (!selectedPieceId.value) return
  store.toggleStructurePointLock(selectedPieceId.value, id)
}

function promoteVertex() {
  if (!canPromoteVertex.value) return
  const ok = store.promoteSelectedVertexToStructurePoint(promoteLabel.value)
  if (ok) promoteLabel.value = ''
}

function suggestName() {
  const idx = selectedVertexIndex.value
  if (idx === null) return '点'
  return `点 ${idx + 1}`
}
</script>

<template>
  <section v-if="selectedPiece" class="panel">
    <h2 class="panel-title">结构点</h2>
    <p class="panel-desc">
      命名骨架点，便于公式重算与对称。任意裁片顶点可升级为结构点。
    </p>

    <div v-if="canPromoteVertex" class="promote-box">
      <div class="section-label">顶点 → 结构点</div>
      <p class="hint">
        已选中顶点 #{{ selectedVertexIndex! + 1 }}，输入名称后设为结构点
      </p>
      <div class="promote-row">
        <input
          v-model="promoteLabel"
          type="text"
          :placeholder="suggestName()"
          maxlength="20"
          @keydown.enter="promoteVertex"
        />
        <button class="promote-btn" :disabled="!promoteLabel.trim()" @click="promoteVertex">
          设为结构点
        </button>
      </div>
    </div>

    <ul v-if="structurePoints.length" class="sp-list">
      <li
        v-for="sp in structurePoints"
        :key="sp.id"
        class="sp-item"
        :class="{ active: selectedStructurePointId === sp.id }"
        @click="selectPoint(sp.id)"
      >
        <span class="sp-label">{{ sp.label }}</span>
        <span class="sp-coords">{{ sp.x.toFixed(1) }}, {{ sp.y.toFixed(1) }}</span>
        <button
          class="lock-btn"
          :title="sp.locked ? '已锁定，点击解锁' : '点击锁定'"
          @click.stop="toggleLock(sp.id)"
        >
          {{ sp.locked ? '🔒' : '🔓' }}
        </button>
      </li>
    </ul>

    <p v-else-if="!canPromoteVertex" class="hint">
      选中裁片后，点击顶点再在此命名；或选用带结构点的 Block（如比基尼下装）
    </p>

    <p v-if="selectedStructurePoint?.locked" class="hint">
      「{{ selectedStructurePoint.label }}」已锁定，请在列表中解锁后再拖拽
    </p>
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
  margin-bottom: 12px;
}

.section-label {
  font-size: 11px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--text-muted);
  margin-bottom: 6px;
}

.promote-box {
  margin-bottom: 14px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--border);
}

.promote-row {
  display: flex;
  gap: 6px;
}

.promote-row input {
  flex: 1;
  min-width: 0;
  padding: 6px 8px;
  font-size: 12px;
  border: 1px solid var(--border);
  border-radius: 6px;
}

.promote-btn {
  flex-shrink: 0;
  padding: 6px 10px;
  font-size: 12px;
  border: none;
  border-radius: 6px;
  background: #5a189a;
  color: #fff;
  cursor: pointer;
}

.promote-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.sp-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.sp-item {
  display: grid;
  grid-template-columns: 1fr auto auto;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  border-radius: 6px;
  cursor: pointer;
  font-size: 12px;
}

.sp-item:hover {
  background: rgba(123, 44, 191, 0.08);
}

.sp-item.active {
  background: rgba(123, 44, 191, 0.15);
  outline: 1px solid rgba(123, 44, 191, 0.35);
}

.sp-label {
  font-weight: 600;
  color: #5a189a;
}

.sp-coords {
  font-variant-numeric: tabular-nums;
  color: var(--text-muted);
  font-size: 11px;
}

.lock-btn {
  border: none;
  background: none;
  cursor: pointer;
  font-size: 14px;
  line-height: 1;
  padding: 2px 4px;
}

.hint {
  font-size: 12px;
  color: var(--text-muted);
  line-height: 1.5;
}
</style>
