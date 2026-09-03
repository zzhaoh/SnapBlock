<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { getEdgeSeamAllowance, type SeamLineView } from '@snapblock/core'
import { usePatternStore } from '@/stores/pattern'

const store = usePatternStore()
const {
  seamAllowance,
  showSeamAllowance,
  seamLineView,
  selectedPieceId,
  selectedEdgeIndex,
  editablePieces,
} = storeToRefs(store)

const viewOptions: { value: SeamLineView; label: string }[] = [
  { value: 'both', label: '双线' },
  { value: 'net', label: '净样 (L14)' },
  { value: 'cut', label: '毛样 (L1)' },
]

const selectedPiece = computed(() =>
  editablePieces.value.find((p) => p.id === selectedPieceId.value) ?? null,
)

const pieceDefaultSeam = computed(() => {
  const piece = selectedPiece.value
  if (!piece) return seamAllowance.value
  return piece.defaultSeamAllowance ?? seamAllowance.value
})

const edgeSeamValue = ref('')

watch(
  [selectedPiece, selectedEdgeIndex, seamAllowance],
  () => {
    const piece = selectedPiece.value
    if (!piece || selectedEdgeIndex.value === null) {
      edgeSeamValue.value = ''
      return
    }
    const defaultCm = piece.defaultSeamAllowance ?? seamAllowance.value
    edgeSeamValue.value = getEdgeSeamAllowance(
      piece,
      selectedEdgeIndex.value,
      defaultCm,
    ).toFixed(2)
  },
  { immediate: true },
)

function onEdgeSeamInput(raw: string) {
  const value = Number(raw)
  if (!Number.isFinite(value) || value < 0) return
  store.setSelectedEdgeSeamAllowance(value)
}

function onPieceDefaultSeamInput(raw: string) {
  const value = Number(raw)
  if (!Number.isFinite(value) || value < 0) return
  if (!selectedPieceId.value) return
  store.setPieceDefaultSeamAllowance(selectedPieceId.value, value)
}

function resetPieceDefaultSeam() {
  if (!selectedPieceId.value) return
  store.clearPieceDefaultSeamAllowance(selectedPieceId.value)
}
</script>

<template>
  <div class="seam-panel">
    <div class="field-group toggle-row">
      <label class="field-label">缝份预览</label>
      <input v-model="showSeamAllowance" type="checkbox" />
    </div>

    <div v-if="showSeamAllowance" class="field-group">
      <label class="field-label">全局缝份 (cm)</label>
      <input v-model.number="seamAllowance" type="number" min="0" max="5" step="0.1" />
    </div>

    <div class="field-group">
      <label class="field-label">显示模式</label>
      <div class="view-toggle">
        <button
          v-for="opt in viewOptions"
          :key="opt.value"
          type="button"
          class="view-btn"
          :class="{ active: seamLineView === opt.value }"
          @click="seamLineView = opt.value"
        >
          {{ opt.label }}
        </button>
      </div>
    </div>

    <template v-if="selectedPiece && showSeamAllowance">
      <div class="section-label">选中裁片</div>
      <div class="field-group">
        <label class="field-label">本片默认缝份 (cm)</label>
        <input
          type="number"
          min="0"
          max="5"
          step="0.1"
          :value="pieceDefaultSeam"
          @change="onPieceDefaultSeamInput(($event.target as HTMLInputElement).value)"
        />
        <button
          v-if="selectedPiece.defaultSeamAllowance !== undefined"
          type="button"
          class="link-btn"
          @click="resetPieceDefaultSeam"
        >
          恢复全局默认
        </button>
      </div>

      <div v-if="selectedEdgeIndex !== null" class="field-group">
        <label class="field-label">边 {{ selectedEdgeIndex + 1 }} 缝份 (cm)</label>
        <input
          type="number"
          min="0"
          max="5"
          step="0.1"
          :value="edgeSeamValue"
          @input="onEdgeSeamInput(($event.target as HTMLInputElement).value)"
        />
        <p class="hint">与全局/片默认相同则自动清除 override</p>
      </div>
    </template>
  </div>
</template>

<style scoped>
.section-label {
  font-size: 11px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--text-muted);
  margin: 12px 0 8px;
}

.field-group {
  margin-bottom: 12px;
}

.field-label {
  display: flex;
  justify-content: space-between;
  font-size: 12px;
  font-weight: 500;
  margin-bottom: 4px;
}

.toggle-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.toggle-row input[type='checkbox'] {
  width: auto;
  accent-color: var(--accent);
}

.view-toggle {
  display: flex;
  gap: 4px;
}

.view-btn {
  flex: 1;
  padding: 6px 4px;
  font-size: 11px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--surface);
  cursor: pointer;
  color: var(--text-muted);
}

.view-btn.active {
  border-color: var(--accent);
  color: var(--accent);
  background: var(--accent-light);
}

.hint {
  margin-top: 4px;
  font-size: 11px;
  color: var(--text-muted);
}

.link-btn {
  margin-top: 4px;
  padding: 0;
  border: none;
  background: none;
  font-size: 11px;
  color: var(--accent);
  cursor: pointer;
  text-decoration: underline;
}
</style>
